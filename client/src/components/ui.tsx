import {
createContext,
useContext,
useEffect,
useMemo,
useRef,
useState,
type ReactNode,
} from "react";
import { Upload } from "lucide-react";
import {
  STRINGS,
  type Dict,
  type IconStyle,
  type Lang,
  type ThemeName,
} from "../lib/i18n";
import { formatBytes, saveBlob } from "../lib/files";

export interface AppState {
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
  iconStyle: IconStyle;
  setIconStyle: (s: IconStyle) => void;
  t: Dict;
  rtl: boolean;
}

export const AppCtx = createContext<AppState>({
  lang: "ar",
  setLang: () => {},
  theme: "light",
  setTheme: () => {},
  iconStyle: "original",
  setIconStyle: () => {},
  t: STRINGS.ar,
  rtl: true,
});

export function useApp(): AppState {
  return useContext(AppCtx);
}

export function useStoredState<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(key);
      return saved ? (saved as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try {
      window.localStorage.setItem(key, v);
    } catch {
      /* storage unavailable */
    }
  };
  return [value, set];
}

export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

export function FilePicker({
  label,
  accept,
  onFile,
  file,
}: {
  label: string;
  accept: string;
  onFile: (f: File | null) => void;
  file: File | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <button
        type="button"
        className="surface-soft flex w-full items-center gap-3 px-4 py-3 text-start"
        onClick={() => inputRef.current?.click()}
        aria-label={label}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          <Upload size={20} />
        </span>
        <span className="min-w-0">
          <span className="block font-bold">{label}</span>
          {file ? (
            <span className="block truncate text-sm" style={{ color: "var(--dim)" }}>
              {file.name} · {formatBytes(file.size)}
            </span>
          ) : null}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        onChange={(e) => {
          onFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      className="rounded-xl px-3 py-2 text-sm font-semibold"
      style={{ background: "rgba(214,61,47,0.14)", color: "var(--accent-2)" }}
      role="alert"
    >
      {children}
    </p>
  );
}

/**
 * Bilingual notice shown whenever extracted document text was cut at the
 * 60,000-character cap: both languages are always rendered so the warning
 * is unmissable whichever interface language is active.
 */
export function TruncationNotice() {
  return (
    <div
      className="rounded-xl px-3 py-2 text-sm font-semibold"
      style={{ background: "rgba(233,161,59,0.18)", color: "var(--text)" }}
      role="alert"
    >
      <p dir="rtl" lang="ar">
        {STRINGS.ar.summarize.truncatedNotice}
      </p>
      <p dir="ltr" lang="en">
        {STRINGS.en.summarize.truncatedNotice}
      </p>
    </div>
  );
}

/**
 * Bilingual outcome of a save attempt: both languages are always rendered
 * (like TruncationNotice) so the result is unmissable in either interface
 * language. Failures get a retry button — a download never fails silently.
 */
export function SaveNotice({
  status,
  onRetry,
}: {
  status: "idle" | "saving" | "saved" | "failed";
  onRetry?: () => void;
}) {
  if (status === "idle") return null;
  if (status === "saving") {
    return (
      <p className="mt-3 text-sm font-semibold" style={{ color: "var(--dim)" }} role="status">
        {STRINGS.ar.common.saving} · {STRINGS.en.common.saving}
      </p>
    );
  }
  if (status === "saved") {
    return (
      <div
        className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold"
        style={{ background: "rgba(45,212,191,0.16)", color: "var(--text)" }}
        role="status"
      >
        <p dir="rtl" lang="ar">{STRINGS.ar.common.savedToDownloads}</p>
        <p dir="ltr" lang="en">{STRINGS.en.common.savedToDownloads}</p>
      </div>
    );
  }
  return (
    <div
      className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold"
      style={{ background: "rgba(214,61,47,0.14)", color: "var(--text)" }}
      role="alert"
    >
      <p dir="rtl" lang="ar">{STRINGS.ar.common.saveFailed}</p>
      <p dir="ltr" lang="en">{STRINGS.en.common.saveFailed}</p>
      {onRetry ? (
        <button type="button" className="btn-ghost mt-2" onClick={onRetry}>
          {STRINGS.ar.common.retry} · {STRINGS.en.common.retry}
        </button>
      ) : null}
    </div>
  );
}

/** Bilingual message shown when a result player can't load/play its file. */
export function PlaybackErrorNote() {
  return (
    <div
      className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold"
      style={{ background: "rgba(214,61,47,0.14)", color: "var(--text)" }}
      role="alert"
    >
      <p dir="rtl" lang="ar">{STRINGS.ar.common.playbackFailed}</p>
      <p dir="ltr" lang="en">{STRINGS.en.common.playbackFailed}</p>
    </div>
  );
}

export function ResultCard({
  title,
  blob,
  filename,
  note,
}: {
  title: string;
  blob: Blob;
  filename: string;
  note?: string;
}) {
  const { t } = useApp();
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [mediaError, setMediaError] = useState(false);
  // Memoize the File wrapper: creating a new File on every render would
  // revoke and recreate the object URL each time, which leaves media
  // players stuck at 0:00 (the src keeps changing under them). The URL is
  // revoked only when the result itself changes or the card unmounts, so
  // it stays stable for as long as the result is on screen.
  const file = useMemo(
    () => (blob instanceof File ? blob : new File([blob], filename)),
    [blob, filename],
  );
  const url = useObjectUrl(file);

  const doSave = async () => {
    setSaveStatus("saving");
    try {
      await saveBlob(blob, filename);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("failed");
    }
  };

  return (
    <div className="surface-card p-4">
      <p className="font-heading text-lg font-bold">{title}</p>
      <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
        {filename} · {formatBytes(blob.size)}
      </p>
      {note ? (
        <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
          {note}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-accent"
          onClick={() => {
            void doSave();
          }}
          disabled={saveStatus === "saving"}
          aria-label={`${t.common.download} ${filename}`}
        >
          {t.common.download}
        </button>
        {blob.type.startsWith("audio/") && url ? (
          <audio
            controls
            preload="metadata"
            src={url}
            className="max-w-full flex-1"
            aria-label={title}
            onError={() => setMediaError(true)}
          />
        ) : null}
        {blob.type.startsWith("video/") && url ? (
          <video
            controls
            preload="metadata"
            src={url}
            className="w-full rounded-xl"
            aria-label={title}
            onError={() => setMediaError(true)}
          />
        ) : null}
      </div>
      {mediaError ? <PlaybackErrorNote /> : null}
      <SaveNotice
        status={saveStatus}
        onRetry={
          saveStatus === "failed"
            ? () => {
                void doSave();
              }
            : undefined
        }
      />
    </div>
  );
}
