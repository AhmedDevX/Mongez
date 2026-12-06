import { useEffect, useMemo, useState, type ComponentType } from "react";
import {
ArrowRight,
BookOpenCheck,
Clapperboard,
FileAudio,
FileSearch,
Gauge,
Languages,
Palette,
RefreshCw,
Scissors,
} from "lucide-react";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { AppCtx, useStoredState } from "./components/ui";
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
// (and the name Mongez). A language the user picks with the toggle is saved
// and always wins over this detection.
function detectDeviceLang(): Lang {
  try {
    const nav = window.navigator.language?.toLowerCase() ?? "";
    return nav.startsWith("ar") ? "ar" : "en";
  } catch {
    return "ar";
  }
}

export function App() {
  const [lang, setLang] = useStoredState<Lang>("multi-tool-lang", detectDeviceLang());
  const [theme, setTheme] = useStoredState<ThemeName>("multi-tool-theme", "light");
  const [iconStyle, setIconStyle] = useStoredState<IconStyle>(
    "multi-tool-icon-style",
    "original",
  );
  const [tool, setTool] = useState<ToolId | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [iconOpen, setIconOpen] = useState(false);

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

  const iconStyleName = (s: IconStyle) =>
    s === "original" ? t.iconOriginal : t.themeNames[s];

  const ActiveTool = tool ? TOOL_COMPONENTS[tool] : null;

  return (
    <AppCtx.Provider value={state}>
      <div className="app-shell" data-theme={theme} dir={rtl ? "rtl" : "ltr"} lang={lang}>
        <SafeAreaTopScrim backgroundColor="transparent" />
        <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-2 gap-y-3 px-4 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <AppIcon variant={iconStyle} size={46} />
            <div className="min-w-0">
              <p className="font-heading text-xl font-black leading-tight">{t.appName}</p>
              <p className="text-sm leading-snug" style={{ color: "var(--dim)" }}>
                {t.appTagline}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="chip flex items-center gap-1.5"
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              aria-label={t.language}
            >
              <Languages size={16} />
              {t.language}
            </button>
            <div className="relative">
              <button
                type="button"
                className="chip flex items-center gap-1.5"
                onClick={() => {
                  setIconOpen((o) => !o);
                  setThemeOpen(false);
                }}
                aria-label={t.iconColor}
                aria-expanded={iconOpen}
              >
                <AppIcon variant={iconStyle} size={18} />
                {t.iconColor}
              </button>
              {iconOpen ? (
                <div className="surface-card absolute end-0 top-full z-20 mt-2 w-60 p-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {ICON_STYLES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="flex flex-col items-center gap-1 rounded-xl px-1 py-2"
                        style={
                          iconStyle === s
                            ? { background: "var(--surface-2)" }
                            : undefined
                        }
                        onClick={() => {
                          setIconStyle(s);
                          setIconOpen(false);
                        }}
                        aria-label={`${t.iconColor}: ${iconStyleName(s)}`}
                        aria-pressed={iconStyle === s}
                      >
                        <AppIcon variant={s} size={38} />
                        <span className="text-xs font-semibold leading-tight">
                          {iconStyleName(s)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="relative">
              <button
                type="button"
                className="chip flex items-center gap-1.5"
                onClick={() => {
                  setThemeOpen((o) => !o);
                  setIconOpen(false);
                }}
                aria-label={t.theme}
                aria-expanded={themeOpen}
              >
                <Palette size={16} />
                {t.themeNames[theme]}
              </button>
              {themeOpen ? (
                <div className="surface-card absolute end-0 top-full z-20 mt-2 w-44 p-2">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start font-semibold"
                      style={theme === th.id ? { background: "var(--surface-2)" } : undefined}
                      onClick={() => {
                        setTheme(th.id);
                        setThemeOpen(false);
                      }}
                      aria-label={`${t.theme}: ${t.themeNames[th.id]}`}
                      aria-pressed={theme === th.id}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-full border"
                        style={{ background: th.swatch, borderColor: "var(--border)" }}
                      />
                      {t.themeNames[th.id]}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl px-4 pb-10 pt-4">
          {tool && ActiveTool ? (
            <div>
              <button
                type="button"
                className="chip mb-4 flex items-center gap-1.5"
                onClick={() => setTool(null)}
                aria-label={t.back}
              >
                <ArrowRight
                  size={16}
                  style={{ transform: rtl ? "none" : "rotate(180deg)" }}
                />
                {t.back}
              </button>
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
