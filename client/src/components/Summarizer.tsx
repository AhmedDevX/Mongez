import { useState } from "react";
import { FileText, Sparkles } from "lucide-react";
import { FilePicker, ErrorNote, SaveNotice, TruncationNotice, useApp } from "./ui";
import { baseName, extractText } from "../lib/files";
import { generateDocument, type DocData } from "../lib/docgen";
import { analyzeDocument, TEXT_LIMIT } from "../lib/localSummary";

type SummaryResult = DocData;

type SummaryFormat = "pptx" | "pdf" | "docx" | "txt" | "md" | "html";
const FORMATS: SummaryFormat[] = ["pptx", "pdf", "docx", "txt", "md", "html"];

export function Summarizer() {
  const { t, lang } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState("");
  const [extracted, setExtracted] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [genBusy, setGenBusy] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [lastGen, setLastGen] = useState<{ format: SummaryFormat; summaryOnly: boolean } | null>(null);

  const onFile = async (f: File | null) => {
    setFile(f);
    setResult(null);
    setError("");
    setExtracted("");
    if (!f) return;
    setExtracting(true);
    try {
      const text = await extractText(f);
      if (!text.trim()) throw new Error("empty");
      setExtracted(text);
    } catch {
      setError(t.summarize.extractFailed);
    } finally {
      setExtracting(false);
    }
  };

  const text = extracted || pasted;
  const charCount = text.length;

  // Everything runs on the device: the text is already extracted locally,
  // and the summary / tidy-up / outline are built locally too — no server.
  const runSummarize = () => {
    setError("");
    if (!text.trim()) {
      setError(t.summarize.needText);
      return;
    }
    setWorking(true);
    // Let the "working" state paint before the (synchronous) analysis.
    setTimeout(() => {
      try {
        setResult(analyzeDocument(text, lang, file?.name));
      } catch {
        setError(t.summarize.localFailed);
      } finally {
        setWorking(false);
      }
    }, 30);
  };

  const gen = async (format: SummaryFormat, summaryOnly: boolean) => {
    if (!result) return;
    const key = `${format}-${summaryOnly ? "s" : "f"}`;
    setGenBusy(key);
    setError("");
    setSaveStatus("saving");
    setLastGen({ format, summaryOnly });
    try {
      const base = file ? baseName(file.name) : "document";
      await generateDocument(
        format,
        {
          title: result.title,
          summary: result.summary,
          cleaned: result.cleaned,
          sections: result.sections,
        },
        summaryOnly,
        lang,
        `${base}-${summaryOnly ? "summary" : "full"}`,
      );
      setSaveStatus("saved");
    } catch {
      // Generation or the save itself failed — say so visibly (the
      // SaveNotice below offers a retry of the same format).
      setSaveStatus("failed");
      setError(t.summarize.genFailed);
    } finally {
      setGenBusy("");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p style={{ color: "var(--dim)" }}>{t.summarize.dropHint}</p>
      <FilePicker
        label={t.common.chooseFile}
        accept=".pdf,.docx,.xlsx,.xls,.pptx,.csv,.txt,.md,.json,.html,.htm"
        file={file}
        onFile={onFile}
      />
      {extracting ? <p style={{ color: "var(--dim)" }}>{t.common.processing}</p> : null}
      {extracted ? (
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--accent)" }}>
          <FileText size={16} />
          {t.summarize.fileLoaded} · {charCount.toLocaleString()} {t.summarize.chars}
        </p>
      ) : null}
      {charCount > TEXT_LIMIT ? <TruncationNotice /> : null}
      <textarea
        className="field min-h-28"
        placeholder={t.summarize.pastePlaceholder}
        value={pasted}
        onChange={(e) => {
          setPasted(e.target.value);
          if (e.target.value) setExtracted("");
        }}
        aria-label={t.summarize.pastePlaceholder}
      />
      <button
        type="button"
        className="btn-accent flex items-center justify-center gap-2"
        onClick={runSummarize}
        disabled={working || extracting}
      >
        <Sparkles size={18} />
        {working ? t.summarize.working : t.summarize.summarizeBtn}
      </button>
      <p className="text-sm leading-6" style={{ color: "var(--dim)" }}>
        {t.summarize.methodNote}
      </p>
      <ErrorNote>{error}</ErrorNote>

      {result ? (
        <div className="flex flex-col gap-4">
          <div className="surface-card p-4">
            <h3 className="font-heading text-xl font-extrabold">{result.title}</h3>
            <h4 className="font-heading mt-4 font-bold" style={{ color: "var(--accent)" }}>
              {t.summarize.summaryTitle}
            </h4>
            <p className="mt-1 whitespace-pre-wrap leading-8">{result.summary}</p>
          </div>
          <div className="surface-card p-4">
            <h4 className="font-heading font-bold" style={{ color: "var(--accent)" }}>
              {t.summarize.cleanedTitle}
            </h4>
            <p className="mt-1 whitespace-pre-wrap leading-8">{result.cleaned}</p>
          </div>
          <div className="surface-card p-4">
            <h4 className="font-heading font-bold" style={{ color: "var(--accent)" }}>
              {t.summarize.outlineTitle}
            </h4>
            <div className="mt-2 flex flex-col gap-3">
              {result.sections.map((s, i) => (
                <div key={i}>
                  <p className="font-bold">{s.heading}</p>
                  <ul className="mt-1 list-disc ps-5 leading-7">
                    {s.bullets.map((b, j) => (
                      <li key={j}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
          <div className="surface-card p-4">
            <p className="font-heading font-bold">{t.summarize.generateAs}</p>
            <p className="mt-2 text-sm font-semibold" style={{ color: "var(--dim)" }}>
              {t.summarize.genFull}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <button
                  key={`f-${f}`}
                  type="button"
                  className="chip"
                  disabled={genBusy !== ""}
                  onClick={() => gen(f, false)}
                  aria-label={`${t.summarize.genFull} ${t.summarize.formats[f]}`}
                >
                  {genBusy === `${f}-f` ? t.common.processing : t.summarize.formats[f]}
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm font-semibold" style={{ color: "var(--dim)" }}>
              {t.summarize.genSummaryOnly}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <button
                  key={`s-${f}`}
                  type="button"
                  className="chip"
                  disabled={genBusy !== ""}
                  onClick={() => gen(f, true)}
                  aria-label={`${t.summarize.genSummaryOnly} ${t.summarize.formats[f]}`}
                >
                  {genBusy === `${f}-s` ? t.common.processing : t.summarize.formats[f]}
                </button>
              ))}
            </div>
            <SaveNotice
              status={saveStatus}
              onRetry={
                saveStatus === "failed" && lastGen
                  ? () => {
                      void gen(lastGen.format, lastGen.summaryOnly);
                    }
                  : undefined
              }
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
