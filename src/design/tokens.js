// Three visual directions being tried for Standings and score entry, picked with
// ?style=a|b|c (remembered on this device) or the temporary switcher. With no
// style picked the app looks as it always has. Styling only: same data, same rules.
//
// Each style: one or two font families (no monospace; tabular figures so numbers
// line up), four text sizes (s, m, l, xl; a row's score is always its largest),
// one corner radius, an 8px spacing grid with one side margin, and a palette per
// theme. Team colors carry the screen; gold is only the primary button and the
// outline of your own match.

const SYSTEM = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

export const STYLES = {
  a: {
    id: "a", name: "Broadcast",
    fonts: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600&display=swap",
    display: `"Barlow Condensed", ${SYSTEM}`, text: `Barlow, ${SYSTEM}`, title: `"Barlow Condensed", ${SYSTEM}`,
    size: { s: 13, m: 17, l: 26, xl: 40 }, weight: { name: 600, lead: 700, score: 700 },
    radius: 0, margin: 16, rowGap: 2, list: "blocks",
    dark: { bg: "#0a0a0c", surface: "#17181c", raised: "#22242a", text: "#f4f4f5", muted: "#a1a1aa", divider: "#0a0a0c", header: "#0a0a0c", headerInk: "#f4f4f5", tab: "#0a0a0c", gold: "#d4af37", onGold: "#141005", live: "#4ade80", warn: "#fb923c" },
    light: { bg: "#e9e9ec", surface: "#ffffff", raised: "#f4f4f5", text: "#0a0a0c", muted: "#52525b", divider: "#e9e9ec", header: "#0a0a0c", headerInk: "#f4f4f5", tab: "#ffffff", gold: "#7f620f", onGold: "#ffffff", live: "#15803d", warn: "#b45309" },
  },
  b: {
    id: "b", name: "Clubhouse",
    fonts: "https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700&family=Libre+Caslon+Text:wght@400;700&display=swap",
    display: `"Libre Franklin", ${SYSTEM}`, text: `"Libre Franklin", ${SYSTEM}`, title: `"Libre Caslon Text", Georgia, serif`,
    size: { s: 12, m: 15, l: 22, xl: 32 }, weight: { name: 500, lead: 700, score: 700 },
    radius: 0, margin: 16, rowGap: 0, list: "ruled",
    dark: { bg: "#101a14", surface: "#101a14", raised: "#18261d", text: "#f3eee2", muted: "#b5ad98", divider: "#33473a", header: "#0b3d26", headerInk: "#f3eee2", tab: "#0d1611", gold: "#c9a84c", onGold: "#16120a", live: "#6fcf8e", warn: "#e3a05a" },
    light: { bg: "#f8f4ea", surface: "#f8f4ea", raised: "#efe8d6", text: "#1d2a22", muted: "#5e5a4e", divider: "#d6ccb4", header: "#0b3d26", headerInk: "#f8f4ea", tab: "#f8f4ea", gold: "#7a5f12", onGold: "#ffffff", live: "#1f6e3b", warn: "#9a5310" },
  },
  c: {
    id: "c", name: "Clean",
    fonts: null,
    display: SYSTEM, text: SYSTEM, title: SYSTEM,
    size: { s: 13, m: 16, l: 22, xl: 34 }, weight: { name: 500, lead: 650, score: 650 },
    radius: 14, margin: 16, rowGap: 8, list: "cards",
    dark: { bg: "#000000", surface: "#1c1c1e", raised: "#2c2c2e", text: "#f5f5f7", muted: "#a1a1a6", divider: "#38383a", header: "#000000", headerInk: "#f5f5f7", tab: "#000000", gold: "#d4af37", onGold: "#141005", live: "#32d74b", warn: "#ff9f0a" },
    light: { bg: "#ffffff", surface: "#f2f2f7", raised: "#e5e5ea", text: "#1c1c1e", muted: "#6c6c70", divider: "#e5e5ea", header: "#ffffff", headerInk: "#1c1c1e", tab: "#ffffff", gold: "#7f620f", onGold: "#ffffff", live: "#1a7f37", warn: "#b25000" },
  },
};

// The style chosen for this device: ?style= wins (and is remembered); "off" clears it.
export function pickStyle() {
  if (typeof window === "undefined") return null;
  let id = null;
  try {
    const q = new URLSearchParams(window.location.search).get("style");
    if (q) { localStorage.setItem("jr_style_seen", "1"); if (STYLES[q]) localStorage.setItem("jr_style", q); else localStorage.removeItem("jr_style"); }
    id = localStorage.getItem("jr_style");
  } catch {}
  return STYLES[id] ? id : null;
}

export function saveStyle(id) {
  try { if (id && STYLES[id]) localStorage.setItem("jr_style", id); else localStorage.removeItem("jr_style"); } catch {}
}

// Tokens for a style in the current theme.
export function tokensFor(id, theme) {
  const s = STYLES[id];
  if (!s) return null;
  return { ...s, c: theme === "light" ? s.light : s.dark, theme };
}

// Load a style's web fonts once.
export function loadFonts(t) {
  if (!t?.fonts || typeof document === "undefined") return;
  if (document.querySelector(`link[data-style-font="${t.id}"]`)) return;
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = t.fonts; l.dataset.styleFont = t.id;
  document.head.appendChild(l);
}

// Whether this device has opened a style link (so the switcher stays reachable
// from today's look too).
export function styleSeen() {
  try { return localStorage.getItem("jr_style_seen") === "1"; } catch { return false; }
}
