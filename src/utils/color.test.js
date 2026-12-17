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
