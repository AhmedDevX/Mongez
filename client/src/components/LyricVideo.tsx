import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { FilePicker, ResultCard, ErrorNote, useApp, useObjectUrl } from "./ui";
import { baseName, pickRecorderMime } from "../lib/files";

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [text];
}

export function LyricVideo() {
  const { t, rtl } = useApp();
  const [song, setSong] = useState<File | null>(null);
  const [bgVideo, setBgVideo] = useState<File | null>(null);
  const [bgImage, setBgImage] = useState<File | null>(null);
  const [lyrics, setLyrics] = useState("");
  const [fontSize, setFontSize] = useState(54);
  const [color, setColor] = useState("#ffffff");
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [currentLine, setCurrentLine] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Blob | null>(null);

  const songUrl = useObjectUrl(song);
  const videoUrl = useObjectUrl(bgVideo);
  const imageUrl = useObjectUrl(bgImage);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef(0);

  const lines = lyrics.split("\n").map((l) => l.trim()).filter(Boolean);
  const hasBg = Boolean(bgVideo || bgImage);

  // Load the background image element when chosen.
  useEffect(() => {
    if (!imageUrl) {
      imageRef.current = null;
      return;
    }
    const img = new Image();
    img.src = imageUrl;
    img.onload = () => {
      imageRef.current = img;
    };
  }, [imageUrl]);

  const lineAt = (time: number, duration: number): number => {
    if (!lines.length || !duration || !Number.isFinite(duration)) return 0;
    return Math.min(lines.length - 1, Math.floor((time / duration) * lines.length));
  };

  const drawFrame = () => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);

    const video = videoRef.current;
    const img = imageRef.current;
    const drawCover = (srcW: number, srcH: number, draw: (x: number, y: number, w: number, h: number) => void) => {
      const scale = Math.max(W / srcW, H / srcH);
      const w = srcW * scale;
      const h = srcH * scale;
      draw((W - w) / 2, (H - h) / 2, w, h);
    };
    if (bgVideo && video && video.videoWidth > 0) {
      drawCover(video.videoWidth, video.videoHeight, (x, y, w, h) => ctx.drawImage(video, x, y, w, h));
    } else if (img) {
      drawCover(img.naturalWidth, img.naturalHeight, (x, y, w, h) => ctx.drawImage(img, x, y, w, h));
    }

    // Slight dark veil so the words stay readable.
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(0, 0, W, H);

    if (audio && lines.length) {
      const idx = lineAt(audio.currentTime, audio.duration);
      setCurrentLine(idx);
      const line = lines[idx] ?? "";
      ctx.font = `800 ${fontSize}px Cairo, Tajawal, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const wrapped = wrapText(ctx, line, W * 0.86);
      const lineHeight = fontSize * 1.5;
      const startY = H / 2 - ((wrapped.length - 1) * lineHeight) / 2;
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 14;
      ctx.lineWidth = Math.max(2, fontSize / 12);
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.fillStyle = color;
      wrapped.forEach((wl, i) => {
        const y = startY + i * lineHeight;
        ctx.strokeText(wl, W / 2, y);
        ctx.fillText(wl, W / 2, y);
      });
      ctx.shadowBlur = 0;
    }
  };

  // Continuous preview rendering.
  useEffect(() => {
    const loop = () => {
      drawFrame();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgVideo, bgImage, lines.length, lyrics, fontSize, color, song]);

  // Size the canvas from the background media.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let w = 720;
    let h = 1280;
    const video = videoRef.current;
    if (bgVideo && video && video.videoWidth > 0) {
      w = video.videoWidth;
      h = video.videoHeight;
    } else if (imageRef.current) {
      w = imageRef.current.naturalWidth;
      h = imageRef.current.naturalHeight;
    }
    const scale = Math.min(1, 1280 / Math.max(w, h));
    canvas.width = Math.max(2, Math.round(w * scale));
    canvas.height = Math.max(2, Math.round(h * scale));
  }, [bgVideo, bgImage, videoUrl, imageUrl]);

  const ensureAudioGraph = () => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current) return;
    const AC: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const actx = new AC();
    const src = actx.createMediaElementSource(audio);
    const dest = actx.createMediaStreamDestination();
    src.connect(actx.destination);
    src.connect(dest);
    audioCtxRef.current = actx;
    streamDestRef.current = dest;
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    const video = videoRef.current;
    if (!audio) return;
    ensureAudioGraph();
    if (playing) {
      audio.pause();
      video?.pause();
      setPlaying(false);
    } else {
      await audioCtxRef.current?.resume().catch(() => {});
      await audio.play().catch(() => {});
      if (bgVideo) await video?.play().catch(() => {});
      setPlaying(true);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const record = async () => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    const video = videoRef.current;
    if (!canvas || !audio) return;
    if (!song || !hasBg || !lines.length) {
      setError(t.lyrics.needAll);
      return;
    }
    setError("");
    setResult(null);
    ensureAudioGraph();
    await audioCtxRef.current?.resume().catch(() => {});
    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (streamDestRef.current) tracks.push(...streamDestRef.current.stream.getAudioTracks());
    const mime = pickRecorderMime();
    const recorder = new MediaRecorder(new MediaStream(tracks), {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 160_000,
    });
    recorderRef.current = recorder;
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      setRecording(false);
      setPlaying(false);
      setResult(new Blob(chunks, { type: mime ?? "video/webm" }));
    };
    audio.currentTime = 0;
    if (video) {
      video.currentTime = 0;
      await video.play().catch(() => {});
    }
    recorder.start(250);
    setRecording(true);
    await audio.play().catch(() => {});
    setPlaying(true);
  };

  const onAudioEnded = () => {
    setPlaying(false);
    videoRef.current?.pause();
    if (recording) stopRecording();
  };

  return (
    <div className="flex flex-col gap-4">
      <FilePicker label={t.lyrics.song} accept="audio/*" file={song} onFile={setSong} />
      <FilePicker
        label={t.lyrics.bgVideo}
        accept="video/*"
        file={bgVideo}
        onFile={(f) => {
          setBgVideo(f);
          if (f) setBgImage(null);
        }}
      />
      <FilePicker
        label={t.lyrics.bgImage}
        accept="image/*"
        file={bgImage}
        onFile={(f) => {
          setBgImage(f);
          if (f) setBgVideo(null);
        }}
      />

      <div className="surface-card overflow-hidden">
        <canvas ref={canvasRef} width={720} height={1280} className="block max-h-[70vh] w-full object-contain" aria-label={t.lyrics.preview} />
      </div>
      <p className="text-center text-sm font-semibold" style={{ color: "var(--dim)" }}>
        {lines.length ? `${t.lyrics.lineNow}: ${currentLine + 1} / ${lines.length}` : t.lyrics.hint}
      </p>

      <div>
        <label htmlFor="lyrics-text" className="mb-1 block font-bold">
          {t.lyrics.lyricsLabel}
        </label>
        <textarea
          id="lyrics-text"
          className="field min-h-36"
          placeholder={t.lyrics.lyricsPlaceholder}
          value={lyrics}
          onChange={(e) => setLyrics(e.target.value)}
          dir={rtl ? "rtl" : "ltr"}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="lyric-font-size" className="mb-1 block font-bold">
            {t.lyrics.fontSize}: {fontSize}
          </label>
          <input
            id="lyric-font-size"
            type="range"
            min={28}
            max={110}
            step={2}
            value={fontSize}
            onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
            aria-label={t.lyrics.fontSize}
          />
        </div>
        <div>
          <label htmlFor="lyric-color" className="mb-1 block font-bold">
            {t.lyrics.textColor}
          </label>
          <input
            id="lyric-color"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="field h-11 p-1"
            aria-label={t.lyrics.textColor}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost flex items-center gap-2" onClick={togglePlay} disabled={!song}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
          {t.lyrics.preview}
        </button>
        {recording ? (
          <button type="button" className="btn-accent" onClick={stopRecording}>
            {t.lyrics.stop}
          </button>
        ) : (
          <button type="button" className="btn-accent" onClick={record} disabled={!song || !hasBg}>
            {t.lyrics.record}
          </button>
        )}
      </div>
      {recording ? <p style={{ color: "var(--dim)" }}>{t.lyrics.recording}</p> : null}
      <ErrorNote>{error}</ErrorNote>
      {result ? (
        <ResultCard
          title={t.tools.lyrics.title}
          blob={result}
          filename={`${song ? baseName(song.name) : "lyrics"}-lyrics.webm`}
        />
      ) : null}

      {/* Hidden media elements driving the canvas */}
      {songUrl ? (
        <audio ref={audioRef} src={songUrl} onEnded={onAudioEnded} className="hidden" preload="auto" />
      ) : null}
      {videoUrl ? (
        <video
          ref={videoRef}
          src={videoUrl}
          muted
          loop
          playsInline
          preload="auto"
          className="hidden"
          onLoadedMetadata={() => {
            const canvas = canvasRef.current;
            const video = videoRef.current;
            if (canvas && video && video.videoWidth > 0) {
              const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
              canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
              canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
            }
          }}
        />
      ) : null}
    </div>
  );
}
