import { useState } from "react";
import { FilePicker, ResultCard, ErrorNote, useApp, useObjectUrl } from "./ui";
import { baseName, bufferToWav, decodeAudio } from "../lib/files";

export function PitchChanger() {
  const { t } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [semitones, setSemitones] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const url = useObjectUrl(file);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const buffer = await decodeAudio(file);
      const rate = Math.pow(2, semitones / 12);
      const newLength = Math.max(1, Math.floor(buffer.length / rate));
      const Ctor: typeof OfflineAudioContext =
        window.OfflineAudioContext ??
        (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
      const offline = new Ctor(buffer.numberOfChannels, newLength, buffer.sampleRate);
      const src = offline.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.connect(offline.destination);
      src.start();
      const rendered = await offline.startRendering();
      setResult(bufferToWav(rendered));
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
        label={t.pitch.pick}
        accept="audio/*"
        file={file}
        onFile={(f) => {
          setFile(f);
          setResult(null);
          setError("");
        }}
      />
      {url ? <audio controls src={url} className="w-full" aria-label={t.pitch.pick} /> : null}
      <div>
        <label htmlFor="semitones" className="mb-1 block font-bold">
          {t.pitch.semitones}: {semitones > 0 ? `+${semitones}` : semitones}
        </label>
        <input
          id="semitones"
          type="range"
          min={-12}
          max={12}
          step={1}
          value={semitones}
          onChange={(e) => setSemitones(parseInt(e.target.value, 10))}
          aria-label={t.pitch.semitones}
        />
        <div className="flex justify-between text-sm" style={{ color: "var(--dim)" }}>
          <span>-12</span>
          <span>0</span>
          <span>+12</span>
        </div>
      </div>
      <p className="text-sm" style={{ color: "var(--dim)" }}>
        {t.pitch.previewNote}
      </p>
      <button type="button" className="btn-accent" onClick={run} disabled={!file || busy}>
        {busy ? t.pitch.working : t.pitch.run}
      </button>
      <ErrorNote>{error}</ErrorNote>
      {result ? (
        <ResultCard
          title={`${t.pitch.semitones}: ${semitones > 0 ? `+${semitones}` : semitones}`}
          blob={result}
          filename={`${base}-pitch${semitones >= 0 ? "+" : ""}${semitones}.wav`}
        />
      ) : null}
    </div>
  );
}
