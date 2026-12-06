import { useId } from "react";
import type { IconStyle } from "../lib/i18n";

// The Mongez app icon: one fixed shape — a bold letter M whose left stroke
// is a wrench, whose middle strokes are lined document pages, and which
// carries a play triangle on its right stroke (design #3, chosen by the
// user). Only the colors change per variant: the default is the official
// teal-and-gold gradient on a dark tile; the other variants reuse the exact
// palettes of the app's themes.

interface IconPalette {
  /** Background tile gradient stops, top-left → bottom-right. */
  bg: string[];
  /** Main glyph color (wrench stroke + right stroke base). */
  glyph: string;
  /** Second document-page stroke (the rising diagonal). */
  glyphAlt: string;
  /** Right stroke color (lets the default run teal → gold across the M). */
  right: string;
  /** Document line color, drawn over the page strokes. */
  detail: string;
  /** Play triangle color. */
  play: string;
  /**
   * Optional vertical glyph gradient (top → bottom) used for the whole M
   * and the play triangle instead of the flat colors — the official icon
   * fades teal at the top into gold at the bottom.
   */
  glyphGrad?: [string, string];
  /** Optional tile outline (glass variant). */
  border?: string;
}

const PALETTES: Record<IconStyle, IconPalette> = {
  // Official icon: teal-to-gold gradient M on a dark teal-navy tile,
  // gold text lines on the document pages.
  original: {
    bg: ["#0b2129", "#05070d"],
    glyph: "#14b8a6",
    glyphAlt: "#d9b45b",
    right: "#eab308",
    detail: "#eec95f",
    play: "#f5c451",
    glyphGrad: ["#15b8a6", "#eab308"],
  },
  // Light theme: deep emerald tile, warm paper glyph, amber play.
  light: {
    bg: ["#0f766e", "#0b4f4a"],
    glyph: "#f7f2e4",
    glyphAlt: "#ffffff",
    right: "#f7f2e4",
    detail: "rgba(6,60,54,0.5)",
    play: "#e9a13b",
  },
  // Dark theme: charcoal tile, teal glyph.
  dark: {
    bg: ["#26262c", "#101012"],
    glyph: "#2dd4bf",
    glyphAlt: "#5eead4",
    right: "#2dd4bf",
    detail: "rgba(0,0,0,0.5)",
    play: "#f4f2ee",
  },
  // Ocean theme: deep-sea gradient tile, pale glyph, amber play.
  ocean: {
    bg: ["#1899bd", "#0b3242"],
    glyph: "#eafaff",
    glyphAlt: "#ffffff",
    right: "#eafaff",
    detail: "rgba(4,34,46,0.5)",
    play: "#ffb454",
  },
  // Sunset theme: burnt-orange tile, cream glyph.
  sunset: {
    bg: ["#e97e2f", "#d63d2f"],
    glyph: "#ffedd5",
    glyphAlt: "#fff7ed",
    right: "#ffedd5",
    detail: "rgba(120,25,15,0.45)",
    play: "#fff7ed",
  },
  // Violet theme: deep violet tile, lilac-to-pink glyph.
  violet: {
    bg: ["#3b2a6d", "#1d1430"],
    glyph: "#a78bfa",
    glyphAlt: "#f472b6",
    right: "#a78bfa",
    detail: "rgba(10,5,30,0.5)",
    play: "#fbbf24",
  },
  // Glass theme: the frosted gradient backdrop, white glyph, gold play.
  glass: {
    bg: ["#0f766e", "#7c2d4e", "#f0562f"],
    glyph: "rgba(255,255,255,0.95)",
    glyphAlt: "#ffffff",
    right: "rgba(255,255,255,0.95)",
    detail: "rgba(8,47,58,0.35)",
    play: "#ffd166",
    border: "rgba(255,255,255,0.5)",
  },
};

// Horizontal "text lines" centered on the two document-page diagonals.
const LINES_DOWN: [number, number][] = [
  [84.5, 99.6],
  [93.7, 112.9],
  [102.9, 126.2],
  [112.1, 139.5],
];
const LINES_UP: [number, number][] = [
  [127.7, 133.2],
  [138.5, 116.8],
  [149.3, 100.4],
  [160.1, 84],
];

export function AppIcon({
  variant,
  size = 40,
}: {
  variant: IconStyle;
  size?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradId = `mongez-icon-${uid}`;
  const glyphGradId = `mongez-glyph-${uid}`;
  const p = PALETTES[variant];
  const stops = p.bg.map((c, i) => ({
    c,
    o: p.bg.length <= 1 ? 0 : i / (p.bg.length - 1),
  }));
  const glyphFill = p.glyphGrad ? `url(#${glyphGradId})` : p.glyph;
  const glyphAltFill = p.glyphGrad ? `url(#${glyphGradId})` : p.glyphAlt;
  const rightFill = p.glyphGrad ? `url(#${glyphGradId})` : p.right;
  const playFill = p.glyphGrad ? `url(#${glyphGradId})` : p.play;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      aria-hidden="true"
      focusable="false"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1="30"
          y1="15"
          x2="215"
          y2="228"
        >
          {stops.map((s) => (
            <stop key={s.o} offset={s.o} stopColor={s.c} />
          ))}
        </linearGradient>
        {p.glyphGrad ? (
          <linearGradient
            id={glyphGradId}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="48"
            x2="0"
            y2="196"
          >
            <stop offset={0} stopColor={p.glyphGrad[0]} />
            <stop offset={1} stopColor={p.glyphGrad[1]} />
          </linearGradient>
        ) : null}
      </defs>
      <rect x="10" y="10" width="220" height="220" rx="54" fill={`url(#${gradId})`} />
      {p.border ? (
        <rect
          x="12"
          y="12"
          width="216"
          height="216"
          rx="52"
          fill="none"
          stroke={p.border}
          strokeWidth="3"
        />
      ) : null}
      {/* The M: left (wrench) stroke + falling page diagonal, rising page
          diagonal, right stroke. */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M64 180 L64 70 L118 148" stroke={glyphFill} strokeWidth="27" />
        <path d="M118 148 L172 66" stroke={glyphAltFill} strokeWidth="27" />
        <path d="M172 66 L172 180" stroke={rightFill} strokeWidth="27" />
      </g>
      {/* Wrench head over the top of the left stroke. */}
      <circle cx="64" cy="72" r="21" fill={glyphFill} />
      {/* Document text lines on the two page diagonals. */}
      <g stroke={p.detail} strokeWidth="5.5" strokeLinecap="round">
        {LINES_DOWN.map(([x, y]) => (
          <line key={`d-${x}`} x1={x - 9} y1={y} x2={x + 9} y2={y} />
        ))}
        {LINES_UP.map(([x, y]) => (
          <line key={`u-${x}`} x1={x - 9} y1={y} x2={x + 9} y2={y} />
        ))}
      </g>
      {/* The wrench jaw notch, cut with the tile's own gradient so it
          blends seamlessly into the background. */}
      <polygon points="49,50 79,50 64,79" fill={`url(#${gradId})`} />
      {/* Play triangle on the right stroke. */}
      <path
        d="M177 103 L205 122 L177 141 Z"
        fill={playFill}
        stroke={playFill}
        strokeWidth="9"
        strokeLinejoin="round"
      />
    </svg>
  );
}
