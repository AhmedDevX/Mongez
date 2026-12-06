import { useMemo, useState } from "react";
import { FilePicker, ResultCard, ErrorNote, TruncationNotice, useApp } from "./ui";
import {
baseName,
bufferToWav,
decodeAudio,
detectKind,
extOf,
extractText,
type FileKind,
} from "../lib/files";
import { analyzeDocument } from "../lib/localSummary";
import { buildDocumentBlob, type GenFormat } from "../lib/docgen";

const DOC_FORMATS: { id: GenFormat; label: string }[] = [
  { id: "docx", label: "Word (DOCX)" },
  { id: "pdf", label: "PDF" },
  { id: "pptx", label: "PowerPoint (PPTX)" },
  { id: "xlsx", label: "Excel (XLSX)" },
];

interface Target {
  id: string;
  label: string;
}

function targetsFor(kind: FileKind, ext: string): Target[] {
  switch (kind) {
    case "image":
      return [
        { id: "png", label: "PNG" },
        { id: "jpeg", label: "JPG" },
        { id: "webp", label: "WebP" },
      ].filter((t) => t.id !== ext && !(t.id === "jpeg" && ext === "jpg"));
    case "audio":
      return [{ id: "wav", label: "WAV" }];
    case "video":
      return [{ id: "wav", label: "WAV (audio only)" }];
    case "text": {
      const all: Target[] = [
        { id: "txt", label: "TXT" },
        { id: "md", label: "Markdown" },
        { id: "html", label: "HTML" },
        { id: "csv", label: "CSV" },
        { id: "json", label: "JSON" },
      ];
      return all.filter((t) => t.id !== ext);
    }
    case "document": {
      // Full round-trip between Word / PDF / PowerPoint / Excel: the
      // content is extracted on-device and rebuilt in the target format.
      const list: Target[] = DOC_FORMATS.filter((f) => f.id !== ext).map((f) => ({
        id: f.id,
        label: f.label,
      }));
      list.push({ id: "txt", label: "TXT" });
      if (ext === "docx" || ext === "xlsx" || ext === "xls") {
        list.push({ id: "csv", label: "CSV" }, { id: "html", label: "HTML" });
      }
      if (ext === "xlsx" || ext === "xls") list.push({ id: "json", label: "JSON" });
      return list;
    }
    default:
      return [];
  }
}

async function convertImage(file: File, target: string): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  if (target === "jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("image encode failed"))),
      `image/${target}`,
      0.92,
    ),
  );
}

function mdToHtml(md: string, title: string): string {
  const body = md
    .split(/\n{2,}/)
    .map((block) => {
      const b = block.trim();
      if (!b) return "";
      if (b.startsWith("### ")) return `<h3>${b.slice(4)}</h3>`;
      if (b.startsWith("## ")) return `<h2>${b.slice(3)}</h2>`;
      if (b.startsWith("# ")) return `<h1>${b.slice(2)}</h1>`;
      const lines = b.split("\n");
      if (lines.every((l) => l.trim().startsWith("- ") || l.trim().startsWith("* "))) {
        return `<ul>${lines.map((l) => `<li>${l.trim().replace(/^[-*]\s+/, "")}</li>`).join("")}</ul>`;
      }
      return `<p>${b.replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${title}</title></head>\n<body>\n${body}\n</body></html>`;
}

function csvToJson(csv: string): string {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return "[]";
  const split = (line: string) =>
    line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, "").trim());
  const headers = split(lines[0] ?? "");
  const rows = lines.slice(1).map((line) => {
    const cells = split(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h || `col${i + 1}`] = cells[i] ?? "";
    });
    return obj;
  });
  return JSON.stringify(rows, null, 2);
}

function rowsToCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0] ?? {});
  const escCell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => escCell(r[k])).join(","))].join("\n");
}

export function Converter() {
  const { t, lang } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [docTruncated, setDocTruncated] = useState(false);

  const kind = file ? detectKind(file) : "unknown";
  const targets = useMemo(
    () => (file ? targetsFor(kind, extOf(file.name)) : []),
    [file, kind],
  );
  const activeTarget = targets.some((x) => x.id === target) ? target : (targets[0]?.id ?? "");

  const run = async () => {
    if (!file || !activeTarget) return;
    setBusy(true);
    setError("");
    setResult(null);
    setDocTruncated(false);
    try {
      const base = baseName(file.name);
      const ext = extOf(file.name);
      if (kind === "image") {
        const blob = await convertImage(file, activeTarget);
        setResult({ blob, name: `${base}.${activeTarget === "jpeg" ? "jpg" : activeTarget}` });
      } else if (kind === "audio" || kind === "video") {
        const buffer = await decodeAudio(file);
        setResult({ blob: bufferToWav(buffer), name: `${base}.wav` });
      } else if (kind === "document") {
        if (
          activeTarget === "docx" ||
          activeTarget === "pdf" ||
          activeTarget === "pptx" ||
          activeTarget === "xlsx"
        ) {
          const text = await extractText(file);
          if (!text.trim()) {
            setError(t.convert.emptyDoc);
            return;
          }
          const data = analyzeDocument(text, lang, file.name);
          setDocTruncated(Boolean(data.truncated));
          const blob = await buildDocumentBlob(activeTarget, data, false, lang);
          setResult({ blob, name: `${base}.${activeTarget}` });
        } else if (activeTarget === "csv" && (ext === "xlsx" || ext === "xls")) {
          const XLSX = await import("xlsx");
          const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
          const first = wb.SheetNames[0];
          const sheet = first ? wb.Sheets[first] : undefined;
          const csv = sheet ? XLSX.utils.sheet_to_csv(sheet) : "";
          setResult({ blob: new Blob([csv], { type: "text/csv" }), name: `${base}.csv` });
        } else if (activeTarget === "json" && (ext === "xlsx" || ext === "xls")) {
          const XLSX = await import("xlsx");
          const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
          const first = wb.SheetNames[0];
          const sheet = first ? wb.Sheets[first] : undefined;
          const rows = sheet
            ? (XLSX.utils.sheet_to_json(sheet) as Record<string, unknown>[])
            : [];
          const json = JSON.stringify(rows, null, 2);
          setResult({ blob: new Blob([json], { type: "application/json" }), name: `${base}.json` });
        } else if (activeTarget === "html" && ext === "docx") {
          const { docxToHtml } = await import("../lib/files");
          const html = await docxToHtml(file, base);
          setResult({ blob: new Blob([html], { type: "text/html" }), name: `${base}.html` });
        } else if (activeTarget === "csv" && ext === "docx") {
          const text = await extractText(file);
          setResult({ blob: new Blob([text], { type: "text/plain" }), name: `${base}.csv` });
        } else {
          const text = await extractText(file);
          setResult({
            blob: new Blob([text], { type: "text/plain" }),
            name: `${base}.${activeTarget}`,
          });
        }
      } else if (kind === "text") {
        const raw = await file.text();
        if (activeTarget === "html") {
          const html = mdToHtml(raw, base);
          setResult({ blob: new Blob([html], { type: "text/html" }), name: `${base}.html` });
        } else if (activeTarget === "json" && ext === "csv") {
          const json = csvToJson(raw);
          setResult({ blob: new Blob([json], { type: "application/json" }), name: `${base}.json` });
        } else if (activeTarget === "csv" && ext === "json") {
          const parsed = JSON.parse(raw) as Record<string, unknown>[];
          const csv = rowsToCsv(Array.isArray(parsed) ? parsed : [parsed]);
          setResult({ blob: new Blob([csv], { type: "text/csv" }), name: `${base}.csv` });
        } else if (activeTarget === "md") {
          setResult({ blob: new Blob([raw], { type: "text/markdown" }), name: `${base}.md` });
        } else {
          setResult({ blob: new Blob([raw], { type: "text/plain" }), name: `${base}.txt` });
        }
      }
    } catch {
      setError(t.convert.convertFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FilePicker
        label={t.common.chooseFile}
        accept="image/*,audio/*,video/*,.txt,.md,.csv,.json,.html,.pdf,.docx,.xlsx,.xls,.pptx"
        file={file}
        onFile={(f) => {
          setFile(f);
          setResult(null);
          setError("");
          setDocTruncated(false);
        }}
      />
      {!file ? <p style={{ color: "var(--dim)" }}>{t.convert.pickFirst}</p> : null}
      {file ? (
        <p className="text-sm font-semibold" style={{ color: "var(--dim)" }}>
          {t.convert.kinds[kind]} · {file.name}
        </p>
      ) : null}
      {file && targets.length === 0 ? <ErrorNote>{t.convert.noTargets}</ErrorNote> : null}
      {file && targets.length > 0 ? (
        <>
          <div>
            <p className="mb-2 font-bold">{t.convert.toFormat}</p>
            <div className="flex flex-wrap gap-2">
              {targets.map((tg) => (
                <button
                  key={tg.id}
                  type="button"
                  className="chip"
                  data-active={activeTarget === tg.id}
                  onClick={() => setTarget(tg.id)}
                  aria-label={`${t.convert.toFormat} ${tg.label}`}
                >
                  {tg.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn-accent" onClick={run} disabled={busy}>
            {busy ? t.common.processing : t.convert.convertBtn}
          </button>
        </>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
      {docTruncated ? <TruncationNotice /> : null}
      {result ? (
        <ResultCard title={t.convert.done} blob={result.blob} filename={result.name} />
      ) : null}
    </div>
  );
}
