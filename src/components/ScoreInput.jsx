import { useTheme } from "../context/ThemeContext";

// One golfer's score on a hole (Fairway): name, their strokes ("13 strokes, 1
// here" when one falls on this hole), and a − / + stepper. The stepper is 76px
// tall, 52px on short screens (index.html --stepper-h), so Confirm stays on
// screen. `untouched`: still the par default nobody has set, drawn faded.
export default function ScoreInput({ label, hcp, value, onChange, color, par, strokes = 0, untouched = false }) {
  const { TEXT, MUTED } = useTheme();
  const total = Math.max(0, Math.round(Number(hcp) || 0));
  const here = strokes > 0 && total > 0;
  const diff = value - (par || 4);
  const btn = { flex: "0 0 auto", width: "34%", height: "var(--stepper-h)", border: "none", borderRadius: 10, background: "var(--stepper)", color: TEXT, fontSize: 26, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" };
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        {color && <span style={{ width: 4, height: 16, borderRadius: 2, background: color, boxShadow: "0 0 0 1px color-mix(in srgb, #8A938D 60%, transparent)", flexShrink: 0 }} />}
        <span style={{ fontSize: 15, fontWeight: 700, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{label}</span>
      </div>
      <div style={{ fontSize: 12, color: here ? "var(--accent)" : MUTED, fontWeight: here ? 700 : 500, margin: "2px 0 6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {total} stroke{total === 1 ? "" : "s"}{here ? `, ${strokes} here` : ""}
      </div>
      <div role="group" aria-label={`${label} score`} style={{ display: "flex", alignItems: "stretch", gap: 4 }}>
        <button aria-label={`One less for ${label}`} onClick={() => onChange(Math.max(1, value - 1))} style={btn}>−</button>
        <div aria-live="polite" style={{ flex: 1, height: "var(--stepper-h)", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 10,
          fontSize: 28, fontWeight: 800, color: untouched ? MUTED : TEXT, opacity: untouched ? 0.55 : 1,
          boxShadow: untouched ? "inset 0 0 0 1px var(--divider)" : diff < 0 ? "inset 0 0 0 2px var(--accent)" : diff > 0 ? "inset 0 0 0 2px var(--bogey-ink)" : "inset 0 0 0 1px var(--divider)" }}>
          {value}
        </div>
        <button aria-label={`One more for ${label}`} onClick={() => onChange(Math.min(15, value + 1))} style={btn}>+</button>
      </div>
    </div>
  );
}
