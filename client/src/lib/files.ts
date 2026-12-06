// Shared file helpers: download, size formatting, kind detection, text extraction.

// pdf.js worker code, inlined as text and loaded through a blob URL so the
// client stays a single JS bundle.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error text-asset import resolves to the file contents at bundle time
import pdfWorkerCode from "../assets/pdf.worker.min.mjs" with { type: "text" };

let pdfWorkerUrl: string | null = null;
function getPdfWorkerUrl(): string {
  if (!pdfWorkerUrl) {
    pdfWorkerUrl = URL.createObjectURL(
      new Blob([pdfWorkerCode as string], { type: "text/javascript" }),
    );
  }
  return pdfWorkerUrl;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke late: a WebView may only start reading the blob well after the
  // click, and revoking early kills both downloads and media playback.
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error("blob read failed"));
    reader.readAsDataURL(blob);
  });
}

interface AndroidBridge {
  saveFile?: (base64Data: string, filename: string) => boolean;
  saveFileChunk?: (
    base64Data: string,
    filename: string,
    first: boolean,
    last: boolean,
  ) => boolean;
}

const SAVE_CHUNK_BYTES = 256 * 1024;

/**
 * Save a blob to the device. Inside the standalone Android app the WebView
 * exposes a native bridge — blob-anchor downloads don't work there, so the
 * file is handed over as base64. Large files go through saveFileChunk in
 * ~256 KB slices (one giant base64 string silently failed on big WAV
 * outputs); every bridge call reports success/failure, and a reported
 * failure or a thrown bridge error rejects this promise so callers can
 * show the user a real message instead of failing silently. In a regular
 * browser, fall back to the anchor + object URL download.
 */
export async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const bridge = (window as unknown as { Android?: AndroidBridge }).Android;
  if (bridge && typeof bridge.saveFileChunk === "function") {
    const chunk = bridge.saveFileChunk.bind(bridge);
    const total = Math.max(1, Math.ceil(blob.size / SAVE_CHUNK_BYTES));
    for (let i = 0; i < total; i++) {
      const slice = blob.slice(
        i * SAVE_CHUNK_BYTES,
        Math.min(blob.size, (i + 1) * SAVE_CHUNK_BYTES),
      );
      const base64 = await blobToBase64(slice);
      const ok = chunk(base64, filename, i === 0, i === total - 1);
      if (!ok) throw new Error("save failed");
    }
    return;
  }
  if (bridge && typeof bridge.saveFile === "function") {
    const base64 = await blobToBase64(blob);
    const ok = bridge.saveFile(base64, filename);
    if (!ok) throw new Error("save failed");
    return;
  }
  downloadBlob(blob, filename);
}

export function downloadText(text: string, filename: string, mime = "text/plain;charset=utf-8") {
  void saveBlob(new Blob([text], { type: mime }), filename).catch(() => {
    /* fire-and-forget helper; interactive saves surface failures in the UI */
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

export function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export type FileKind = "image" | "audio" | "video" | "text" | "document" | "unknown";

const TEXT_EXTS = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "html", "htm", "xml", "log"]);
const DOC_EXTS = new Set(["pdf", "docx", "xlsx", "xls", "pptx", "odt"]);

export function detectKind(file: File): FileKind {
  const ext = extOf(file.name);
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  if (TEXT_EXTS.has(ext)) return "text";
  if (DOC_EXTS.has(ext)) return "document";
  if (file.type.startsWith("text/")) return "text";
  return "unknown";
}

/** Extract plain text from any supported document/text file. */
export async function extractText(file: File): Promise<string> {
  const ext = extOf(file.name);

  if (ext === "pdf") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = getPdfWorkerUrl();
    const buf = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const line = content.items
        .map((it) => ("str" in it ? (it as { str: string }).str : ""))
        .join(" ");
      pages.push(line);
    }
    return pages.join("\n\n");
  }

  if (ext === "docx") {
    return await extractDocxText(file);
  }

  if (ext === "xlsx" || ext === "xls" || ext === "csv") {
    const XLSX = await import("xlsx");
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const parts: string[] = [];
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      parts.push(`# ${sheetName}`);
      parts.push(XLSX.utils.sheet_to_csv(sheet));
    }
    return parts.join("\n\n");
  }

  if (ext === "pptx") {
    const { unzipSync, strFromU8 } = await import("fflate");
    const buf = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(buf);
    const slideNames = Object.keys(files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => {
        const na = parseInt(a.replace(/\D/g, ""), 10);
        const nb = parseInt(b.replace(/\D/g, ""), 10);
        return na - nb;
      });
    const slides: string[] = [];
    slideNames.forEach((name, idx) => {
      const data = files[name];
      if (!data) return;
      const xml = strFromU8(data);
      const texts = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1] ?? "");
      slides.push(`Slide ${idx + 1}: ${texts.join(" ")}`);
    });
    return slides.join("\n\n");
  }

  // Plain text family — read directly.
  return await file.text();
}

export function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&amp;/g, "&");
}

function paragraphText(pXml: string): string {
  const withBreaks = pXml.replace(/<w:tab[^>]*\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n");
  const runs = [...withBreaks.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) =>
    decodeXmlEntities(m[1] ?? ""),
  );
  return runs.join("");
}

/** Extract plain text from a DOCX file (OpenXML zip read with fflate). */
export async function extractDocxText(file: File): Promise<string> {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const doc = files["word/document.xml"];
  if (!doc) return "";
  const xml = strFromU8(doc);
  const paragraphs = xml.split(/<\/w:p>/).map(paragraphText);
  return paragraphs.filter((p) => p.trim()).join("\n\n");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Convert a DOCX file to a simple standalone HTML document. */
export async function docxToHtml(file: File, title: string): Promise<string> {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const doc = files["word/document.xml"];
  if (!doc) return "";
  const xml = strFromU8(doc);
  const body = xml
    .split(/<\/w:p>/)
    .map((pXml) => {
      const styleMatch = /<w:pStyle w:val="([^"]+)"/.exec(pXml);
      const style = styleMatch?.[1] ?? "";
      const runHtml = [...pXml.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)]
        .map((m) => {
          const rXml = m[1] ?? "";
          const text = [...rXml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
            .map((x) => decodeXmlEntities(x[1] ?? ""))
            .join("");
          if (!text) return "";
          let out = escapeHtml(text);
          if (/<w:b\s*\/>|<w:b w:val="true"/.test(rXml)) out = `<strong>${out}</strong>`;
          if (/<w:i\s*\/>|<w:i w:val="true"/.test(rXml)) out = `<em>${out}</em>`;
          return out;
        })
        .join("");
      if (!runHtml.trim()) return "";
      if (/Heading1|Title/.test(style)) return `<h1>${runHtml}</h1>`;
      if (/Heading2/.test(style)) return `<h2>${runHtml}</h2>`;
      if (/Heading3/.test(style)) return `<h3>${runHtml}</h3>`;
      return `<p>${runHtml}</p>`;
    })
    .filter(Boolean)
    .join("\n");
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>\n<body>\n${body}\n</body></html>`;
}

/** Decode any browser-supported audio file into an AudioBuffer. */
export async function decodeAudio(file: File): Promise<AudioBuffer> {
  const buf = await file.arrayBuffer();
  const Ctor: typeof OfflineAudioContext =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new Ctor(2, 44100, 44100);
  return await ctx.decodeAudioData(buf);
}

/** Encode an AudioBuffer as a 16-bit PCM WAV blob. */
export function bufferToWav(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = length * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const ch = channels[c];
      const sample = Math.max(-1, Math.min(1, ch ? ch[i] ?? 0 : 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

function floatToInt16(data: Float32Array): Int16Array {
  const out = new Int16Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const s = Math.max(-1, Math.min(1, data[i] ?? 0));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/**
 * Encode an AudioBuffer as MP3 (~128 kbps by default) with lamejs. MP3
 * output is roughly 10x smaller than the equivalent WAV, which makes it
 * play reliably in the WebView and transfer fast through the native
 * save bridge.
 */
export async function bufferToMp3(buffer: AudioBuffer, kbps = 128): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new Mp3Encoder(channels, buffer.sampleRate, kbps);
  const left = floatToInt16(buffer.getChannelData(0));
  const right =
    channels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;
  const parts: BlobPart[] = [];
  const BLOCK = 1152;
  for (let i = 0; i < left.length; i += BLOCK) {
    const l = left.subarray(i, i + BLOCK);
    const r = right ? right.subarray(i, i + BLOCK) : undefined;
    const encoded = r ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (encoded.length > 0) parts.push(encoded as unknown as BlobPart);
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(tail as unknown as BlobPart);
  return new Blob(parts, { type: "audio/mpeg" });
}

/** Pick a MediaRecorder mime type that records video+audio as WebM. */
export function pickRecorderMime(): string | undefined {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) return c;
  }
  return undefined;
}
