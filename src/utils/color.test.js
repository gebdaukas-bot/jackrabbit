import test from "node:test";
import assert from "node:assert/strict";
import { teamShade, tieBlend, blendAt, contrast, TIE_TEXT_LIGHT, TIE_TEXT_DARK } from "./color.js";

// Every pair of white, black, grey, blue, green, red and gold, both ways round,
// as stored colors run through teamShade (what the board draws).
const STORED = { white: "#FFFFFF", black: "#000000", grey: "#808080", blue: "#003087", green: "#1B5E20", red: "#C8102E", gold: "#FFD700" };
const span = [0.17, 0.83];

for (const [na, ca] of Object.entries(STORED)) for (const [nb, cb] of Object.entries(STORED)) {
  if (na === nb) continue;
  test(`tie blend ${na} vs ${nb}: one text color at 4.5:1 across the text`, () => {
    const a = teamShade(ca), b = teamShade(cb);
    const r = tieBlend(a, b, { span });
    assert.ok([TIE_TEXT_LIGHT, TIE_TEXT_DARK].includes(r.text));
    for (let k = 0; k <= 40; k++) {
      const x = span[0] + (span[1] - span[0]) * k / 40;
      const c = contrast(r.text, blendAt(a, b, r.s0, r.s1, x));
      assert.ok(c >= 4.5, `${na}/${nb} at ${x.toFixed(2)}: ${c.toFixed(2)}`);
    }
    assert.ok(r.s0 >= 0 && r.s1 <= 1 && r.s0 < r.s1);
    assert.equal(r.outline, na === "black" || nb === "black");
  });
}

test("white vs black: white behind the text, black fading in near its own tip", () => {
  const r = tieBlend(teamShade("#FFFFFF"), teamShade("#000000"), { span });
  assert.equal(r.text, TIE_TEXT_DARK);
  assert.ok(r.s0 >= 0.6, `blend starts at ${r.s0}`);
  const r2 = tieBlend(teamShade("#000000"), teamShade("#FFFFFF"), { span });
  assert.equal(r2.text, TIE_TEXT_DARK);
  assert.ok(r2.s1 <= 0.4, `blend ends at ${r2.s1}`);
});

test("two mid shades keep the even 10%-90% blend", () => {
  const r = tieBlend(teamShade("#003087"), teamShade("#1B5E20"), { span });
  assert.equal(r.s0, 0.1); assert.equal(r.s1, 0.9);
});

// ── Shades keep their own hue (polish 2) ─────────────────────────────────────
import { onTeam, separateShades, shadeDistance, MIN_TEAM_DISTANCE, luminance } from "./color.js";
const hsl = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; const l = (mx + mn) / 2;
  return { h: (h * 60 + 360) % 360, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l }; };
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const BGC = "#132821";
const textCheck = (fill, label) => assert.ok(contrast(fill, onTeam(fill)) >= 4.5, `${label}: ribbon text ${contrast(fill, onTeam(fill)).toFixed(2)}`);

test("the CBS cup's colors keep today's shades", () => {
  assert.equal(teamShade("#1E4FA8"), "#2B62C6");
  assert.equal(teamShade("#7F7F7F"), "#676C69");
  assert.equal(teamShade("#ffffff"), "#F4F5F1");
  assert.equal(teamShade("#000000"), "#0B0D0C");
  assert.deepEqual(separateShades(["#ffffff", "#1E4FA8", "#7F7F7F", "#000000"].map(teamShade)), ["#F4F5F1", "#2B62C6", "#676C69", "#0B0D0C"]);
});

const PAIRS = {
  "navy vs Carolina blue": ["#13294B", "#4B9CD3"],
  "dark navy vs royal blue": ["#000080", "#1E4FA8"],
  "forest vs lime": ["#228B22", "#32CD32"],
  "maroon vs red": ["#800000", "#FF0000"],
  "maroon vs CBS red": ["#800000", "#C8102E"],
};
for (const [label, [x, y]] of Object.entries(PAIRS)) {
  test(`${label}: own hue, readable, apart, blend and ribbon pass`, () => {
    const [a, b] = separateShades([x, y].map(teamShade));
    for (const [orig, f] of [[x, a], [y, b]]) {
      assert.ok(hueGap(hsl(orig).h, hsl(f).h) <= 6, `${orig} → ${f} changed hue`);
      const cb = contrast(f, BGC);
      assert.ok(cb >= 1.8 || (cb >= 1.35 && shadeDistance(f, BGC) >= 40), `${f} on the background ${cb.toFixed(2)}`);
      textCheck(f, `${label} ${f}`);
      assert.notEqual(f, "#0B0D0C");
    }
    assert.ok(shadeDistance(a, b) >= MIN_TEAM_DISTANCE, `${a} vs ${b}: ${shadeDistance(a, b).toFixed(1)}`);
    for (const [l, r] of [[a, b], [b, a]]) {
      const t = tieBlend(l, r, { span });
      for (let k = 0; k <= 40; k++) {
        const xx = span[0] + (span[1] - span[0]) * k / 40;
        assert.ok(contrast(t.text, blendAt(l, r, t.s0, t.s1, xx)) >= 4.5, `${label} halved at ${xx.toFixed(2)}`);
      }
    }
  });
}

test("dark navy still looks blue, not black", () => {
  for (const n of ["#000080", "#001F5B", "#13294B", "#003087"]) {
    const f = teamShade(n), c = hsl(f);
    assert.ok(c.h >= 200 && c.h <= 250 && c.s >= 0.3, `${n} → ${f} (hue ${c.h.toFixed(0)}, sat ${c.s.toFixed(2)})`);
    assert.ok(luminance(f) > 0.03, `${n} → ${f} too dark`);
  }
});

// ── Small marks stand out (3:1 against the surface) ─────────────────────────
import { teamMark, SURFACE } from "./color.js";
test("small marks: deep colors lightened to 3:1, same hue; CBS shades and black untouched", () => {
  for (const raw of ["#003087", "#800000", "#4A148C", "#228B22", "#1B5E20", "#13294B"]) {
    const fill = teamShade(raw);
    for (const surface of ["bg", "card"]) {
      const m = teamMark(fill, surface);
      assert.ok(contrast(m, SURFACE[surface]) >= 3, `${raw} on ${surface}: ${m} ${contrast(m, SURFACE[surface]).toFixed(2)}`);
      assert.ok(hueGap(hsl(fill).h, hsl(m).h) <= 6, `${raw} mark ${m} changed hue`);
    }
  }
  for (const raw of ["#1E4FA8", "#7F7F7F", "#ffffff", "#000000"]) {
    const fill = teamShade(raw);
    assert.equal(teamMark(fill, "bg"), fill); assert.equal(teamMark(fill, "card"), fill);
  }
});
