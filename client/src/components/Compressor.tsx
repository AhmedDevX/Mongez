import { useRef, useState } from "react";
import { FilePicker, ResultCard, ErrorNote, useApp, useObjectUrl } from "./ui";
import { baseName, formatBytes, pickRecorderMime } from "../lib/files";

type Quality = "high" | "medium" | "small";

const BITRATES: Record<Quality, number> = {
  high: 5_000_000,
  medium: 2_000_000,
  small: 800_000,
};

export function Compressor() {
  const { t } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [quality, setQuality] = useState<Quality>("high");
  const [scale, setScale] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const url = useObjectUrl(file);

  const reportProgress = (video: HTMLVideoElement) => {
    if (!video.duration || !Number.isFinite(video.duration)) return;
    const pct = Math.min(100, Math.max(0, Math.round((video.currentTime / video.duration) * 100)));
    if (pct !== progressRef.current) {
      progressRef.current = pct;
      setProgress(pct);
    }
  };

  const closeAudioCtx = () => {
    const actx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (actx && actx.state !== "closed") {
      void actx.close().catch(() => {});
    }
  };

  const stop = () => {
    // Stopping the recorder resolves the run's `finished` promise, and
    // the run's finally block then closes the AudioContext.
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const run = async () => {
    if (!file || !url) return;
    setBusy(true);
    setError("");
    setResult(null);
    progressRef.current = 0;
    setProgress(0);
    try {
      const video = document.createElement("video");
      video.src = url;
      // Silent playback during compression: volume 0 (NOT muted — muting
      // would also silence the audio track that captureStream /
      // MediaElementSource feeds into the recording).
      video.muted = false;
      video.volume = 0;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("load failed"));
      });
      const s = parseFloat(scale);
      const w = Math.max(2, Math.round((video.videoWidth * s) / 2) * 2);
      const h = Math.max(2, Math.round((video.videoHeight * s) / 2) * 2);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas unavailable");

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      // Route the video element's audio into the recording. The source is
      // deliberately NOT connected to actx.destination: nothing should be
      // audible from the speaker while compressing.
      try {
        const AC: typeof AudioContext =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const actx = new AC();
        audioCtxRef.current = actx;
        const src = actx.createMediaElementSource(video);
        const dest = actx.createMediaStreamDestination();
        src.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      } catch {
        /* audio routing unsupported — video-only output */
      }
      const stream = new MediaStream(tracks);
      const mime = pickRecorderMime();
      const recorder = new MediaRecorder(stream, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: BITRATES[quality],
        audioBitsPerSecond: 128_000,
      });
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const finished = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });
      let raf = 0;
      const draw = () => {
        ctx.drawImage(video, 0, 0, w, h);
        reportProgress(video);
        if (!video.ended) raf = requestAnimationFrame(draw);
      };
      video.onended = () => {
        cancelAnimationFrame(raf);
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.start(250);
      await video.play();
      draw();
      await finished;
      cancelAnimationFrame(raf);
      progressRef.current = 100;
      setProgress(100);
      setResult(new Blob(chunks, { type: mime ?? "video/webm" }));
    } catch {
      setError(t.compress.failed);
    } finally {
      setBusy(false);
      recorderRef.current = null;
      closeAudioCtx();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FilePicker
        label={t.compress.pick}
        accept="video/*"
        file={file}
        onFile={(f) => {
          setFile(f);
          setResult(null);
          setError("");
          progressRef.current = 0;
          setProgress(0);
        }}
      />
      {url ? <video controls src={url} className="w-full rounded-2xl" aria-label={t.compress.pick} /> : null}
      {file ? (
        <p className="text-sm font-semibold" style={{ color: "var(--dim)" }}>
          {t.common.size}: {formatBytes(file.size)}
        </p>
      ) : null}
      <div>
        <p className="mb-2 font-bold">{t.compress.quality}</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(BITRATES) as Quality[]).map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              data-active={quality === q}
              onClick={() => setQuality(q)}
              aria-label={t.compress.qualities[q]}
            >
              {t.compress.qualities[q]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 font-bold">{t.compress.scale}</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(t.compress.scales) as (keyof typeof t.compress.scales)[]).map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              data-active={scale === k}
              onClick={() => setScale(k)}
              aria-label={t.compress.scales[k]}
            >
              {t.compress.scales[k]}
            </button>
          ))}
        </div>
      </div>
      {busy ? (
        <button type="button" className="btn-ghost" onClick={stop}>
          {t.lyrics.stop}
        </button>
      ) : (
        <button type="button" className="btn-accent" onClick={run} disabled={!file}>
          {t.compress.start}
        </button>
      )}
      {busy ? <p style={{ color: "var(--dim)" }}>{t.compress.working}</p> : null}
      {busy || result ? (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm font-bold">
            <span>{result && !busy ? t.compress.doneTitle : t.compress.progress}</span>
            <span aria-live="polite">{progress}%</span>
          </div>
          <div
            className="h-3 w-full overflow-hidden rounded-full"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
            role="progressbar"
            aria-label={t.compress.progress}
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${progress}%`,
                background: "var(--accent)",
                transition: "width 0.2s linear",
              }}
            />
          </div>
          {result && file ? (
            <p className="mt-2 text-sm font-semibold" style={{ color: "var(--dim)" }}>
              {t.common.before}: {formatBytes(file.size)} · {t.common.after}: {formatBytes(result.size)}
              {result.size < file.size
                ? ` · −${Math.round((1 - result.size / file.size) * 100)}%`
                : ""}
            </p>
          ) : null}
        </div>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
      {result && file ? (
        <ResultCard
          title={t.compress.doneTitle}
          blob={result}
          filename={`${baseName(file.name)}-compressed.webm`}
          note={t.compress.doneNote}
        />
      ) : null}
    </div>
  );
}
