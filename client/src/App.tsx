import { useEffect, useMemo, useState, type ComponentType } from "react";
import {
ArrowRight,
BookOpenCheck,
Clapperboard,
FileAudio,
FileSearch,
Gauge,
Info,
Languages,
Palette,
RefreshCw,
Scissors,
Settings as SettingsIcon,
} from "lucide-react";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { AppCtx, useApp, useStoredState } from "./components/ui";
import { AppIcon } from "./components/AppIcon";
import {
  ICON_STYLES,
  STRINGS,
  THEMES,
  type IconStyle,
  type Lang,
  type ThemeName,
} from "./lib/i18n";
import { Converter } from "./components/Converter";
import { Summarizer } from "./components/Summarizer";
import { LyricVideo } from "./components/LyricVideo";
import { Compressor } from "./components/Compressor";
import { Separator } from "./components/Separator";
import { PitchChanger } from "./components/PitchChanger";
import { Study } from "./components/Study";

type ToolId = "lyrics" | "summarize" | "convert" | "compress" | "separate" | "pitch" | "study";

const TOOL_COMPONENTS: Record<ToolId, ComponentType> = {
  lyrics: LyricVideo,
  summarize: Summarizer,
  convert: Converter,
  compress: Compressor,
  separate: Separator,
  pitch: PitchChanger,
  study: Study,
};

const TOOL_ICONS: Record<ToolId, ComponentType<{ size?: number | string }>> = {
  lyrics: Clapperboard,
  summarize: FileSearch,
  convert: RefreshCw,
  compress: Gauge,
  separate: Scissors,
  pitch: FileAudio,
  study: BookOpenCheck,
};

const TOOL_ORDER: ToolId[] = ["lyrics", "summarize", "convert", "compress", "separate", "pitch", "study"];

// First run only: follow the device language — an Arabic phone gets the
// Arabic interface (and the name منجز), any other language gets English
// (and the name Mongez). A language the user picks in Settings is saved
// and always wins over this detection.
function detectDeviceLang(): Lang {
  try {
    const nav = window.navigator.language?.toLowerCase() ?? "";
    return nav.startsWith("ar") ? "ar" : "en";
  } catch {
    return "ar";
  }
}

function SettingsPage() {
  const { t, lang, setLang, theme, setTheme, iconStyle, setIconStyle } = useApp();
  const iconStyleName = (s: IconStyle) =>
    s === "original" ? t.iconOriginal : t.themeNames[s];

  return (
    <div className="flex flex-col gap-4">
      {/* Language */}
      <section className="surface-card p-4">
        <h2 className="font-heading flex items-center gap-2 text-lg font-extrabold">
          <Languages size={20} style={{ color: "var(--accent)" }} />
          {t.languageName}
        </h2>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="chip flex-1"
            data-active={lang === "ar"}
            onClick={() => setLang("ar")}
            aria-label="العربية"
            aria-pressed={lang === "ar"}
          >
            العربية
          </button>
          <button
            type="button"
            className="chip flex-1"
            data-active={lang === "en"}
            onClick={() => setLang("en")}
            aria-label="English"
            aria-pressed={lang === "en"}
          >
            English
          </button>
        </div>
      </section>

      {/* Theme */}
      <section className="surface-card p-4">
        <h2 className="font-heading flex items-center gap-2 text-lg font-extrabold">
          <Palette size={20} style={{ color: "var(--accent)" }} />
          {t.theme}
        </h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              className="flex flex-col items-center gap-2 rounded-xl px-2 py-3 font-semibold"
              style={theme === th.id ? { background: "var(--surface-2)" } : undefined}
              onClick={() => setTheme(th.id)}
              aria-label={`${t.theme}: ${t.themeNames[th.id]}`}
              aria-pressed={theme === th.id}
            >
              <span
                className="h-8 w-8 rounded-full border"
                style={{ background: th.swatch, borderColor: "var(--border)" }}
              />
              {t.themeNames[th.id]}
            </button>
          ))}
        </div>
      </section>

      {/* Icon color */}
      <section className="surface-card p-4">
        <h2 className="font-heading flex items-center gap-2 text-lg font-extrabold">
          <AppIcon variant={iconStyle} size={22} />
          {t.iconColor}
        </h2>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {ICON_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              className="flex flex-col items-center gap-1.5 rounded-xl px-1 py-2.5"
              style={iconStyle === s ? { background: "var(--surface-2)" } : undefined}
              onClick={() => setIconStyle(s)}
              aria-label={`${t.iconColor}: ${iconStyleName(s)}`}
              aria-pressed={iconStyle === s}
            >
              <AppIcon variant={s} size={42} />
              <span className="text-xs font-semibold leading-tight">{iconStyleName(s)}</span>
            </button>
          ))}
        </div>
      </section>

      {/* About */}
      <section className="surface-card p-4">
        <h2 className="font-heading flex items-center gap-2 text-lg font-extrabold">
          <Info size={20} style={{ color: "var(--accent)" }} />
          {t.about}
        </h2>
        <div className="mt-3 flex items-center gap-3">
          <AppIcon variant={iconStyle} size={52} />
          <div>
            <p className="font-heading text-lg font-black leading-tight">{t.appName}</p>
            <p className="text-sm" style={{ color: "var(--dim)" }}>
              {t.appTagline}
            </p>
          </div>
        </div>
        <p className="mt-3 leading-7">{t.aboutText}</p>
        <p className="mt-2 text-sm font-semibold" style={{ color: "var(--accent)" }}>
          {t.onDevice}
        </p>
        <ul className="mt-3 flex flex-col gap-2.5">
          {TOOL_ORDER.map((id) => {
            const Icon = TOOL_ICONS[id];
            return (
              <li key={id} className="flex items-start gap-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                >
                  <Icon size={18} />
                </span>
                <span>
                  <span className="block font-bold">{t.tools[id].title}</span>
                  <span className="block text-sm leading-6" style={{ color: "var(--dim)" }}>
                    {t.tools[id].desc}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function App() {
  const [lang, setLang] = useStoredState<Lang>("multi-tool-lang", detectDeviceLang());
  const [theme, setTheme] = useStoredState<ThemeName>("multi-tool-theme", "light");
  const [iconStyle, setIconStyle] = useStoredState<IconStyle>(
    "multi-tool-icon-style",
    "original",
  );
  const [tool, setTool] = useState<ToolId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const t = STRINGS[lang];
  const rtl = lang === "ar";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.appName;
  }, [lang, t]);

  const state = useMemo(
    () => ({ lang, setLang, theme, setTheme, iconStyle, setIconStyle, t, rtl }),
    [lang, theme, iconStyle, t, rtl],
  );

  const ActiveTool = tool ? TOOL_COMPONENTS[tool] : null;
  const showBack = Boolean(tool || settingsOpen);

  return (
    <AppCtx.Provider value={state}>
      <div className="app-shell" data-theme={theme} dir={rtl ? "rtl" : "ltr"} lang={lang}>
        <SafeAreaTopScrim backgroundColor="transparent" />
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <AppIcon variant={iconStyle} size={46} />
            <div className="min-w-0">
              <p className="font-heading text-xl font-black leading-tight">{t.appName}</p>
              <p className="text-sm leading-snug" style={{ color: "var(--dim)" }}>
                {t.appTagline}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="chip flex shrink-0 items-center gap-1.5"
            onClick={() => {
              setSettingsOpen(true);
              setTool(null);
            }}
            aria-label={t.settings}
          >
            <SettingsIcon size={17} />
            {t.settings}
          </button>
        </header>

        <main className="mx-auto w-full max-w-3xl px-4 pb-10 pt-4">
          {showBack ? (
            <button
              type="button"
              className="chip mb-4 flex items-center gap-1.5"
              onClick={() => {
                setTool(null);
                setSettingsOpen(false);
              }}
              aria-label={t.back}
            >
              <ArrowRight
                size={16}
                style={{ transform: rtl ? "none" : "rotate(180deg)" }}
              />
              {t.back}
            </button>
          ) : null}

          {settingsOpen ? (
            <div>
              <h1 className="font-heading mb-5 text-2xl font-black">{t.settings}</h1>
              <SettingsPage />
            </div>
          ) : tool && ActiveTool ? (
            <div>
              <h1 className="font-heading mb-1 text-2xl font-black">{t.tools[tool].title}</h1>
              <p className="mb-5" style={{ color: "var(--dim)" }}>
                {t.tools[tool].desc}
              </p>
              <ActiveTool />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {TOOL_ORDER.map((id, i) => {
                const Icon = TOOL_ICONS[id];
                const featured = i === 0;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTool(id)}
                    className={`surface-card flex flex-col gap-2 p-4 text-start ${featured ? "col-span-2" : ""}`}
                    aria-label={t.tools[id].title}
                  >
                    <span
                      className="flex items-center justify-center rounded-2xl"
                      style={{
                        width: featured ? 56 : 46,
                        height: featured ? 56 : 46,
                        background: "var(--accent)",
                        color: "var(--on-accent)",
                      }}
                    >
                      <Icon size={featured ? 28 : 23} />
                    </span>
                    <span className={`font-heading font-extrabold ${featured ? "text-2xl" : "text-base leading-snug"}`}>
                      {t.tools[id].title}
                    </span>
                    <span className="text-sm leading-6" style={{ color: "var(--dim)" }}>
                      {t.tools[id].desc}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </AppCtx.Provider>
  );
}
