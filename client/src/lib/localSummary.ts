// Fully on-device document analysis: no server, no model calls.
// The uploaded file's text is extracted locally (see lib/files), then this
// module tidies it, picks a title, builds an extractive summary from the
// document's own most informative sentences, and groups the content into
// sections with bullet points that docgen turns into new files.

import type { DocData } from "./docgen";

/** Hard cap on how much extracted text the on-device analysis reads.
 *  Anything beyond it is reported via DocData.truncated so the UI can
 *  warn the user instead of silently dropping the rest. */
export const TEXT_LIMIT = 60000;

const PAGE_ARTIFACT = /^(صفحة|page)\s*\d+$/i;

/** Tidy extracted text: normalize whitespace, drop page-number artifacts
 *  and duplicated consecutive lines. */
export function cleanDocumentText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim());
  const out: string[] = [];
  for (const line of lines) {
    if (!line) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (/^\d{1,4}$/.test(line)) continue;
    if (PAGE_ARTIFACT.test(line)) continue;
    if (line === out[out.length - 1]) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n").trim();
}

function splitSentences(text: string): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [];
  const parts = flat
    .split(/(?<=[.!؟?。])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [flat];
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trim()}…` : s;
}

function isHeadingLine(line: string, next?: string): boolean {
  const l = line.trim();
  if (!l || l.length > 70) return false;
  if (/[.!؟?،,;:]$/.test(l)) return false;
  if (l.includes(",") || l.includes("\t")) return false; // table / CSV row
  if (l.split(/\s+/).length > 9) return false;
  if (/^#{1,6}\s/.test(l)) return true;
  // A short line only reads as a heading when a longer body block follows.
  return next !== undefined && next.length > l.length;
}

interface RawSection {
  heading: string;
  lines: string[];
}

function groupSections(blocks: string[], lang: "ar" | "en"): RawSection[] {
  const sections: RawSection[] = [];
  let current: RawSection | null = null;
  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx] ?? "";
    const heading = isHeadingLine(block, blocks[idx + 1]);
    if (heading && current && current.lines.length > 0) {
      sections.push(current);
      current = { heading: block.replace(/^#{1,6}\s+/, ""), lines: [] };
    } else if (heading && !current) {
      current = { heading: block.replace(/^#{1,6}\s+/, ""), lines: [] };
    } else if (current) {
      current.lines.push(block);
    } else {
      current = {
        heading: lang === "ar" ? "نقاط رئيسية" : "Key points",
        lines: [block],
      };
    }
  }
  if (current && (current.lines.length > 0 || sections.length === 0)) {
    sections.push(current);
  }
  return sections.filter((s) => s.lines.length > 0 || sections.length <= 1);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2);
}

/** Extractive summary: score the document's own sentences by combining
 *  (1) word frequency — sentences using the document's most repeated
 *  content words, (2) position — earlier sentences usually state the
 *  topic, with an extra lead bonus for the opening lines, and (3) overlap
 *  with the document title and headings — sentences sharing vocabulary
 *  with them usually carry the main points. The best sentences are kept
 *  in their original order. */
function summarizeExtractive(cleaned: string, title: string, headings: string[]): string {
  const sentences = splitSentences(cleaned).filter(
    (s) => s.length >= 25 && s.length <= 320,
  );
  if (sentences.length < 3) return truncate(cleaned.replace(/\s+/g, " "), 900);
  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of tokenize(s)) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const keyWords = new Set<string>([...tokenize(title), ...headings.flatMap(tokenize)]);
  const scored = sentences.map((s, i) => {
    const words = tokenize(s);
    const raw = words.reduce((sum, w) => sum + (freq.get(w) ?? 0), 0);
    const density = words.length ? raw / Math.sqrt(words.length) : 0;
    const hits = words.filter((w) => keyWords.has(w)).length;
    const overlap = words.length ? hits / words.length : 0;
    const positionBonus = ((sentences.length - i) / sentences.length) * 2;
    const leadBonus = i === 0 ? 1.5 : i === 1 ? 0.75 : 0;
    const score = density * (1 + overlap * 1.5) + positionBonus + overlap * 3 + leadBonus;
    return { s, score };
  });
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const chosen: string[] = [];
  for (const cand of ranked) {
    if (chosen.length >= 6) break;
    // Skip near-duplicates of an already chosen sentence.
    const norm = cand.s.replace(/\s+/g, " ");
    if (chosen.some((c) => c === norm || c.includes(norm) || norm.includes(c))) continue;
    chosen.push(norm);
  }
  const picked = chosen.sort(
    (a, b) => sentences.indexOf(a) - sentences.indexOf(b),
  );
  let out = "";
  for (const p of picked) {
    if (out.length + p.length > 1600) break;
    out = out ? `${out} ${p}` : p;
  }
  return out || truncate(cleaned.replace(/\s+/g, " "), 900);
}

/** Analyze extracted text into the DocData shape docgen consumes. */
export function analyzeDocument(
  rawText: string,
  lang: "ar" | "en",
  sourceName?: string,
): DocData {
  const truncated = rawText.length > TEXT_LIMIT;
  const cleaned = cleanDocumentText(truncated ? rawText.slice(0, TEXT_LIMIT) : rawText);
  const blocks = cleaned.split(/\n+/).map((s) => s.trim()).filter(Boolean);

  // Title: the first short heading-like line, else the file name.
  let title = "";
  const first = blocks[0] ?? "";
  if (first && first.length <= 90 && !/[.!؟?]$/.test(first)) {
    title = first.replace(/^#{1,6}\s+/, "").replace(/^slide \d+:\s*/i, "").trim();
  }
  if (!title && sourceName) {
    title = sourceName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  }
  if (!title) title = truncate(splitSentences(cleaned)[0] ?? "", 60);
  if (!title) title = lang === "ar" ? "مستند" : "Document";

  // Heading lines feed both the summary's keyword set and the outline.
  const headings = blocks.filter((b, i) => isHeadingLine(b, blocks[i + 1]));
  const summary = summarizeExtractive(cleaned, title, headings);

  let rawSections = groupSections(blocks, lang);
  // If everything landed in one section but the text is long, chunk the
  // sentences into readable groups so slides/documents get real structure.
  const allSentences = splitSentences(cleaned);
  if (rawSections.length <= 1 && allSentences.length >= 8) {
    rawSections = [];
    for (let i = 0; i < allSentences.length; i += 4) {
      const chunk = allSentences.slice(i, i + 4);
      const headWords = (chunk[0] ?? "").split(/\s+/).slice(0, 6).join(" ");
      rawSections.push({ heading: truncate(headWords, 60), lines: chunk });
    }
  }
  if (rawSections.length > 10) {
    const head = rawSections.slice(0, 9);
    const rest = rawSections.slice(9);
    const merged: RawSection = {
      heading: rest[0]?.heading ?? (lang === "ar" ? "نقاط إضافية" : "More points"),
      lines: rest.flatMap((s) => [s.heading, ...s.lines]),
    };
    rawSections = [...head, merged];
  }

  const sections = rawSections.map((s) => {
    const bullets: string[] = [];
    for (const line of s.lines) {
      for (const sent of splitSentences(line)) {
        if (bullets.length >= 6) break;
        bullets.push(truncate(sent, 220));
      }
      if (bullets.length >= 6) break;
    }
    return {
      heading: truncate(s.heading, 80),
      bullets: bullets.length ? bullets : [truncate(s.lines.join(" "), 220)],
    };
  });

  return { title, summary, cleaned, sections, truncated };
}
