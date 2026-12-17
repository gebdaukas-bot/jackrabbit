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
// color never changes; this only picks what's drawn. Blues, greys, greens and
// whites go to tuned shades that read on #132821; black stays near-black with an
// outline; anything else keeps its hue, adjusted so white or #13231B text on it
// passes 4.5:1 and it doesn't sink into the background.
export const ON_LIGHT = "#13231B", ON_DARK = "#FFFFFF";
const BG = "#132821";
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const shadeCache = new Map();
export function teamShade(hex) {
  if (!hex) return "#676C69";
  if (shadeCache.has(hex)) return shadeCache.get(hex);
  const c = toHsl(hex);
  let out = hex;
  if (!c) out = "#676C69";
  else {
    const l = luminance(hex);
    if (l < 0.012) out = "#0B0D0C";
    else if (l > 0.75 && c.sat < 0.35) out = "#F4F5F1";
    else if (c.sat < 0.12) out = "#676C69";
    else if (c.hue >= 195 && c.hue < 255) out = "#2B62C6";
    else if (c.hue >= 75 && c.hue < 170) out = "#2A7F36";
    else {
      // Keep the hue; lift it off the background, then make sure one text color passes.
      let L = c.l, S = Math.min(Math.max(c.sat, 0.45), 0.85);
      out = fromHsl(c.hue, S, L);
      for (let i = 0; i < 40 && contrast(out, BG) < 1.8; i++) { L = Math.min(0.9, L + 0.02); out = fromHsl(c.hue, S, L); }
      for (let i = 0; i < 40 && Math.max(contrast(out, ON_DARK), contrast(out, ON_LIGHT)) < 4.5; i++) {
        L = contrast(out, ON_DARK) >= contrast(out, ON_LIGHT) ? L - 0.02 : L + 0.02; out = fromHsl(c.hue, S, L);
      }
    }
  }
  shadeCache.set(hex, out);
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
