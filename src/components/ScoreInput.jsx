import { useTheme } from "../context/ThemeContext";
import ScoreShape from "./ScoreShape";

// One golfer's score on a hole (Blend): the name, gold with "1 stroke" or "2
// strokes" under it when they get strokes on this hole (the line is kept empty
// otherwise, so steppers line up), then one joined − / number / + control, 60px
// tall (less on short screens, --stepper-h). The number sits in its score shape
// once touched; until then it's the par default, faded.
export default function ScoreInput({ label, value, onChange, par, strokes = 0, untouched = false }) {
  const { TEXT, MUTED } = useTheme();
  const here = strokes > 0;
  const gold = "var(--stroke-gold)";
  const btn = { flex: "0 0 34%", height: "100%", border: "none", background: "var(--stepper)", color: TEXT, fontSize: 26, fontWeight: 500, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 };
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 15, fontWeight: 500, color: here ? gold : TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ fontSize: 12, height: 16, lineHeight: "16px", color: gold, margin: "1px 0 6px", whiteSpace: "nowrap" }}>
        {here ? `${strokes} stroke${strokes === 1 ? "" : "s"}` : ""}
      </div>
      <div role="group" aria-label={`${label} score${here ? `, ${strokes} stroke${strokes === 1 ? "" : "s"} here` : ""}`}
        style={{ display: "flex", alignItems: "stretch", height: "var(--stepper-h)", border: "1px solid var(--divider)", borderRadius: 2, overflow: "hidden" }}>
        <button aria-label={`One less for ${label}`} onClick={() => onChange(Math.max(1, value - 1))} style={{ ...btn, borderRight: "1px solid var(--divider)" }}>−</button>
        <div aria-live="polite" style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
          {untouched
            ? <span style={{ fontSize: 24, fontWeight: 500, color: MUTED, opacity: 0.7 }}>{value}</span>
            : <ScoreShape gross={value} par={par || 4} size={42} fontSize={24} weight={500} />}
        </div>
        <button aria-label={`One more for ${label}`} onClick={() => onChange(Math.min(15, value + 1))} style={{ ...btn, borderLeft: "1px solid var(--divider)" }}>+</button>
      </div>
    </div>
  );
}
