// Picks readable text color for a given background color, so a team color that's set to
// white (or any other light color) doesn't render white-on-white/light-on-light text.
export function contrastText(hex) {
  if (!hex) return "#FFFFFF";
  return onTeam(hex);
}


function toHsl(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  if (h.length !== 6) return null;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  if ([r, g, b].some(Number.isNaN)) return null;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hue = 0;
  if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  return { hue: (hue * 60 + 360) % 360, sat: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
}

function fromHsl(hue, S, L) {
  const c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs((hue / 60) % 2 - 1)), m = L - c / 2;
  const [R, G, B] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [R, G, B].map(v => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}



// WCAG relative luminance (0 black – 1 white). Below ~0.1 a color is too dim to read
// as text on the dark theme's navy background.
function luminanceChannels(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  return [0, 2, 4].map(i => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

export function luminance(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Blend: the shade a team color is shown in on the green background. The stored
// color never changes; this only picks what's drawn. Each color keeps its own
// hue, and its lightness (and, a little, its saturation) moves only as far as it
// must to stand out from #132821 (see standsOut) and give white or #13231B text 4.5:1. Only a true
// near-black grey becomes black (#0B0D0C, outlined); a dark navy stays blue.
// The CBS cup's four colors keep the shades they have always had.
export const ON_LIGHT = "#13231B", ON_DARK = "#FFFFFF";
const BG = "#132821";
export const MIN_BG = 1.8, MIN_TEXT = 4.5;
const PINNED = { "#1E4FA8": "#2B62C6", "#7F7F7F": "#676C69", "#FFFFFF": "#F4F5F1", "#000000": "#0B0D0C" };
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const textOk = c => Math.max(contrast(c, ON_DARK), contrast(c, ON_LIGHT)) >= MIN_TEXT;
// Stands out from the background: 1.8:1 brighter, or 1.35:1 when its colour is
// very different from the green (ΔE 40+), as navy and maroon are; those would
// otherwise have to turn neon to gain enough brightness.
export const MIN_BG_HUED = 1.35, MIN_BG_DE = 40;
const standsOut = c => contrast(c, BG) >= MIN_BG || (contrast(c, BG) >= MIN_BG_HUED && shadeDistance(c, BG) >= MIN_BG_DE);
const shadeOk = c => standsOut(c) && textOk(c);
const upper = hex => { let h = hex.replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); return "#" + h.toUpperCase(); };
// The smallest change that satisfies `ok`: lightness moves either way, and
// saturation may come down a little (counted as a bigger change), so a very dark
// saturated color such as navy lifts to a deeper blue rather than to neon.
function nearestLightness(hue, sat, L, ok) {
  let best = null, cost = Infinity;
  for (const k of [1, 0.9, 0.8, 0.7, 0.6]) {
    const penalty = (1 - k) * sat * 0.6;
    if (penalty >= cost) break;
    for (let d = 0; d <= 1 && d + penalty < cost; d += 0.005) {
      for (const l of d ? [L + d, L - d] : [L]) {
        if (l < 0.02 || l > 0.98) continue;
        const c = fromHsl(hue, sat * k, l);
        if (ok(c)) { best = c; cost = d + penalty; break; }
      }
    }
  }
  return best;
}
const shadeCache = new Map();
export function teamShade(hex) {
  if (!hex) return PINNED["#7F7F7F"];
  if (shadeCache.has(hex)) return shadeCache.get(hex);
  const key = upper(hex), c = toHsl(hex);
  let out;
  if (PINNED[key]) out = PINNED[key];
  else if (!c) out = PINNED["#7F7F7F"];
  else if (c.sat * (1 - Math.abs(2 * c.l - 1)) < 0.06 && luminance(hex) < 0.012) out = "#0B0D0C"; // near-black grey
  else out = shadeOk(key) ? key : nearestLightness(c.hue, c.sat, c.l, shadeOk) || PINNED["#7F7F7F"];
  shadeCache.set(hex, out);
  return out;
}

// CIE76 colour difference between two shades (Lab), for telling teams apart.
function toLab(hex) {
  const lin = luminanceChannels(hex);
  const [r, g, b] = lin;
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export function shadeDistance(a, b) {
  const [l1, a1, b1] = toLab(a), [l2, a2, b2] = toLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
export const MIN_TEAM_DISTANCE = 20;

// Two teams in one cup whose shades come out too alike (navy and royal blue,
// two greens) are pulled apart: each later team's lightness moves away from the
// earlier one it resembles (still within the background and text limits) until
// they differ by MIN_TEAM_DISTANCE. Pinned CBS shades and black never move.
export function separateShades(fills) {
  const out = [...fills];
  for (let i = 1; i < out.length; i++) {
    const fixed = Object.values(PINNED).includes(out[i]) || out[i] === "#0B0D0C";
    const near = out.slice(0, i).filter(f => shadeDistance(f, out[i]) < MIN_TEAM_DISTANCE);
    if (fixed || !near.length) continue;
    const c = toHsl(out[i]);
    const lighter = luminance(out[i]) >= Math.max(...near.map(luminance));
    const ok = x => shadeOk(x) && out.slice(0, i).every(f => shadeDistance(f, x) >= MIN_TEAM_DISTANCE);
    let found = null;
    for (let d = 0.005; d <= 1 && !found; d += 0.005) {
      for (const l of [c.l + (lighter ? d : -d), c.l + (lighter ? -d : d)]) {
        if (l < 0.02 || l > 0.98) continue;
        const x = fromHsl(c.hue, c.sat, l);
        if (ok(x)) { found = x; break; }
      }
    }
    if (found) out[i] = found;
  }
  return out;
}

// Text on a team shade: white or #13231B, whichever reads better (4.5:1 or more
// for every shade teamShade returns).
export function onTeam(fill) {
  return contrast(fill, ON_DARK) >= contrast(fill, ON_LIGHT) ? ON_DARK : ON_LIGHT;
}

// A team shade used as text or a thin bar on the green background: lifted when
// it would be too dim (black, grey).
export function teamInkOnBg(fill) {
  let out = fill;
  const c = toHsl(fill);
  if (!c) return fill;
  for (let L = c.l, i = 0; i < 40 && contrast(out, BG) < 4.5; i++) { L = Math.min(0.95, L + 0.03); out = fromHsl(c.hue, c.sat, L); }
  return out;
}

// Black is the one shade lost on the background: it gets a 1px #7F8B84 outline.
// Returns a box-shadow (the second argument is unused, kept for old callers).
export function teamOutline(hex) {
  return hex && luminance(hex) < 0.012 ? "inset 0 0 0 1px #7F8B84" : "none";
}

// Halved and tied matches (Blend): a block pointed at both ends, blending from
// the left team's shade to the right team's. Returns the gradient's two stops
// (fractions of the block's width) and one text color, white or #0B1611, that
// keeps 4.5:1 everywhere the text sits (`span`, the middle of the block). It
// starts with an even blend from 10% to 90%; when neither text color passes, the
// blend is pushed toward the darker team's tip (the lighter shade fills more of
// the block) until one does. White vs black ends up white behind the text, with
// black fading in over the last part. `outline` is set when either team is black.
export const TIE_TEXT_LIGHT = "#FFFFFF", TIE_TEXT_DARK = "#0B1611";
const rgbOf = hex => { const h = hex.replace("#", ""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const hexOf = rgb => "#" + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
// The color of the CSS/SVG gradient (sRGB) at x, with stops at s0 and s1.
export function blendAt(a, b, s0, s1, x) {
  const t = x <= s0 ? 0 : x >= s1 ? 1 : (x - s0) / (s1 - s0);
  const A = rgbOf(a), B = rgbOf(b);
  return hexOf(A.map((v, i) => v + (B[i] - v) * t));
}
export function tieBlend(a, b, { span = [0.17, 0.83], samples = 24 } = {}) {
  const minOver = (text, s0, s1) => {
    let m = Infinity;
    for (let k = 0; k <= samples; k++) m = Math.min(m, contrast(text, blendAt(a, b, s0, s1, span[0] + (span[1] - span[0]) * k / samples)));
    return m;
  };
  const darkRight = luminance(b) < luminance(a);
  for (let shift = 0; shift <= 0.9 + 1e-9; shift += 0.01) {
    const s0 = darkRight ? Math.min(0.99, 0.1 + shift) : Math.max(0, 0.1 - shift);
    const s1 = darkRight ? Math.min(1, 0.9 + shift) : Math.max(0.01, 0.9 - shift);
    const light = minOver(TIE_TEXT_LIGHT, s0, s1), dark = minOver(TIE_TEXT_DARK, s0, s1);
    if (light >= 4.5 || dark >= 4.5) {
      const text = light >= dark ? TIE_TEXT_LIGHT : TIE_TEXT_DARK;
      return { s0, s1, text, min: Math.max(light, dark), outline: teamOutline(a) !== "none" || teamOutline(b) !== "none" };
    }
  }
  // Not reached for real shades; fall back to the lighter team's text.
  return { s0: 0.1, s1: 0.9, text: onTeam(luminance(a) > luminance(b) ? a : b), min: 0, outline: teamOutline(a) !== "none" || teamOutline(b) !== "none" };
}

// Small team marks (Blend): squares, chips, thin edge bars and hole strips. A
// deep shade that holds up as a big fill (navy, maroon, dark purple, forest)
// nearly vanishes this small, so the mark keeps the hue and is lightened until
// it has 3:1 against the surface behind it: the page (#132821) or a raised card
// (#21392F). The CBS cup's shades, white and black (outlined) are left alone.
// Large fills (scoreboard, arrow blocks, ribbons) keep teamShade's shade.
export const SURFACE = { bg: "#132821", card: "#21392F" };
export const MIN_MARK = 3;
const markCache = new Map();
export function teamMark(fill, surface = "bg") {
  if (!fill) return fill;
  const s = SURFACE[surface] || surface;
  const key = `${fill}|${s}`;
  if (markCache.has(key)) return markCache.get(key);
  let out = fill;
  const up = upper(fill);
  const fixed = Object.values(PINNED).includes(up) || up === "#0B0D0C" || luminance(fill) > 0.75;
  const c = toHsl(fill);
  if (!fixed && c && contrast(fill, s) < MIN_MARK) {
    for (let l = c.l; l <= 0.97; l += 0.005) {
      const x = fromHsl(c.hue, c.sat, l);
      if (contrast(x, s) >= MIN_MARK) { out = x; break; }
    }
  }
  markCache.set(key, out);
  return out;
}
