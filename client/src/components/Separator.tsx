import { useState } from "react";
import { FilePicker, ResultCard, ErrorNote, useApp } from "./ui";
import { baseName, bufferToMp3, decodeAudio } from "../lib/files";

export function Separator() {
  const { t } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [instrumental, setInstrumental] = useState<Blob | null>(null);
  const [vocals, setVocals] = useState<Blob | null>(null);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    setInstrumental(null);
    setVocals(null);
    try {
      const buffer = await decodeAudio(file);
      if (buffer.numberOfChannels < 2) {
        setError(t.separate.monoNote);
        return;
      }
      const L = buffer.getChannelData(0);
      const R = buffer.getChannelData(1);
      const len = buffer.length;
      const sr = buffer.sampleRate;
      const Ctor: typeof OfflineAudioContext =
        window.OfflineAudioContext ??
        (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;

      // Instrumental: L - R cancels whatever is identical in both channels
      // (usually the lead vocal), keeping the wide stereo music.
      const instCtx = new Ctor(1, len, sr);
      const instBuf = instCtx.createBuffer(1, len, sr);
      const instData = instBuf.getChannelData(0);
      // Vocals-leaning: the shared center content ((L + R) / 2 minus the
      // difference) — a rough extraction of what sits in the middle.
      const vocCtx = new Ctor(1, len, sr);
      const vocBuf = vocCtx.createBuffer(1, len, sr);
      const vocData = vocBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const l = L[i] ?? 0;
        const r = R[i] ?? 0;
        instData[i] = (l - r) * 0.7;
        vocData[i] = (l + r) * 0.5 - Math.abs(l - r) * 0.25;
      }
      // MP3 output: ~10x smaller than WAV, so it plays reliably in the
      // WebView and saves fast through the native bridge.
      setInstrumental(await bufferToMp3(instBuf));
      setVocals(await bufferToMp3(vocBuf));
    } catch {
      setError(t.common.error);
    } finally {
      setBusy(false);
    }
  };

  const base = file ? baseName(file.name) : "audio";

  return (
    <div className="flex flex-col gap-4">
      <FilePicker
        label={t.separate.pick}
        accept="audio/*"
        file={file}
        onFile={(f) => {
          setFile(f);
          setInstrumental(null);
          setVocals(null);
          setError("");
        }}
      />
      <p className="text-sm leading-6" style={{ color: "var(--dim)" }}>
        {t.separate.note}
      </p>
      <button type="button" className="btn-accent" onClick={run} disabled={!file || busy}>
        {busy ? t.separate.working : t.separate.run}
      </button>
      <ErrorNote>{error}</ErrorNote>
      {instrumental ? (
        <ResultCard title={t.separate.instrumental} blob={instrumental} filename={`${base}-instrumental.mp3`} />
      ) : null}
      {vocals ? (
        <ResultCard title={t.separate.vocals} blob={vocals} filename={`${base}-vocals.mp3`} />
      ) : null}
    </div>
  );
}
