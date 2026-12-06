import { useState } from "react";
import { SimpleFilter, SoundTouch, WebAudioBufferSource } from "soundtouchjs";
import { FilePicker, ResultCard, ErrorNote, PlaybackErrorNote, useApp, useObjectUrl } from "./ui";
import { baseName, bufferToMp3, decodeAudio } from "../lib/files";

/**
 * True pitch shift with SoundTouch: the signal is resampled and then
 * time-stretched back by the inverse factor, so the pitch changes while
 * tempo and duration stay the original. A second of silence is appended
 * to the input first so the stretcher flushes the real ending out (the
 * JS port has no flush()); the assembled output is then trimmed to
 * exactly the input length, so the output duration matches the input.
 */
function pitchShift(buffer: AudioBuffer, semitones: number): AudioBuffer {
  if (semitones === 0) return buffer;
  const Ctor: typeof OfflineAudioContext =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new Ctor(2, 1, buffer.sampleRate);
  const pad = buffer.sampleRate; // 1s of silence to flush the tail
  const padded = ctx.createBuffer(2, buffer.length + pad, buffer.sampleRate);
  for (let c = 0; c < 2; c++) {
    const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
    padded.getChannelData(c).set(src);
  }
  const st = new SoundTouch();
  st.pitchSemitones = semitones;
  const filter = new SimpleFilter(new WebAudioBufferSource(padded), st);
  const BLOCK = 4096;
  const chunk = new Float32Array(BLOCK * 2);
  const pieces: Float32Array[] = [];
  let extracted = 0;
  for (;;) {
    const got = filter.extract(chunk, BLOCK);
    if (got <= 0) break;
    pieces.push(chunk.slice(0, got * 2));
    extracted += got;
    if (extracted > padded.length * 2) break; // safety net, never expected
  }
  const out = ctx.createBuffer(2, buffer.length, buffer.sampleRate);
  const left = out.getChannelData(0);
  const right = out.getChannelData(1);
  let pos = 0;
  for (const piece of pieces) {
    for (let i = 0; i + 1 < piece.length && pos < buffer.length; i += 2, pos++) {
      left[pos] = piece[i] ?? 0;
      right[pos] = piece[i + 1] ?? 0;
    }
    if (pos >= buffer.length) break;
  }
  return out;
}

export function PitchChanger() {
  const { t } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [semitones, setSemitones] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const url = useObjectUrl(file);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const buffer = await decodeAudio(file);
      // SoundTouch processing is synchronous CPU work; yield once so the
      // "working" state paints first.
      await new Promise((r) => setTimeout(r, 30));
      const shifted = pitchShift(buffer, semitones);
      // MP3 output: ~10x smaller than WAV, plays reliably in the WebView
      // and saves fast through the native bridge.
      setResult(await bufferToMp3(shifted));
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
          setPreviewError(false);
        }}
      />
      {url ? (
        <audio
          controls
          src={url}
          className="w-full"
          aria-label={t.pitch.pick}
          onError={() => setPreviewError(true)}
        />
      ) : null}
      {previewError ? <PlaybackErrorNote /> : null}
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
          filename={`${base}-pitch${semitones >= 0 ? "+" : ""}${semitones}.mp3`}
        />
      ) : null}
    </div>
  );
}
