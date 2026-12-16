import { useRef } from "react";
import { useTheme } from "../context/ThemeContext";
import { contrastText, teamOutline } from "../utils/color";

const NAMES = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", "0": "Par", "1": "Bogey", "2": "Double", "3": "Triple" };
export const scoreName = (v, par) => NAMES[String(v - par)] || (v - par > 0 ? `+${v - par}` : `${v - par}`);

// One player's score on a hole, for one thumb: five big buttons from birdie to
// triple. Tapping the selected end button again goes past it (eagle and below,
// quad and above), so every score is two taps at most from the common ones.
// `untouched`: still the par default nobody has set, drawn faded.
// `strokes`: the golfer's strokes received in the match, shown beside the name even when 0.
// `fill`: the team's real color, which a chosen score fills with in the trial styles.
export default function ScorePad({ label, sub, value, par, onChange, untouched = false, color, accent, strokes, fill }) {
  const { CARD2, BORDER, TEXT, MUTED, design: d, theme } = useTheme();
  const Z = d?.size;
  const lo = Math.min(par - 1, value), hi = Math.max(par + 3, value);
  // Five slots: the low end, par, bogey, double, the high end.
  const slots = [lo, par, par + 1, par + 2, hi];
  const tap = v => {
    if (v === lo && value === lo && lo <= par - 1) onChange(Math.max(1, lo - 1));
    else if (v === hi && value === hi && hi >= par + 3) onChange(Math.min(15, hi + 1));
    else onChange(v);
  };
  return (
    <div style={{ padding: d ? "4px 0 8px" : "4px 0 6px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: d ? 8 : 6, minWidth: 0 }}>
        {!d && <span style={{ width: 10, height: 10, borderRadius: 3, background: color, flexShrink: 0, alignSelf: "center" }} />}
        <span style={{ fontFamily: d?.display, fontSize: Z ? Z.m : 16, fontWeight: d ? d.weight.lead : 700, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{label}</span>
        {strokes != null && <span title="strokes received" style={{ fontSize: Z ? Z.s : 14, color: MUTED, flexShrink: 0 }}>({Math.max(0, strokes)})</span>}
        {sub && <span style={{ fontSize: Z ? Z.s : 14, color: accent ? "var(--gold-text)" : MUTED, fontWeight: accent ? 700 : 500, whiteSpace: "nowrap", flexShrink: 0 }}>{sub}</span>}
        <span style={{ marginLeft: "auto", fontSize: Z ? Z.s : 14, color: untouched ? MUTED : TEXT, flexShrink: 0 }}>{untouched ? "par?" : scoreName(value, par)}</span>
      </div>
      <div role="radiogroup" aria-label={`${label} score`} style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
        {slots.map((v, i) => {
          const on = v === value;
          return (
            <button key={i} role="radio" aria-checked={on} onClick={() => tap(v)}
              style={d ? {
                // Trial styles: the chosen score fills with the team's color.
                minHeight: 52, borderRadius: d.radius ? 12 : 0, cursor: "pointer", fontVariantNumeric: "tabular-nums", fontFamily: d.display, fontSize: Z.l, fontWeight: d.weight.score,
                border: on && untouched ? `2px dashed ${MUTED}` : "none",
                background: on && !untouched ? fill || color : CARD2, boxShadow: on && !untouched ? teamOutline(fill || color, theme) : "none",
                color: on && !untouched ? contrastText(fill || color) : on ? TEXT : MUTED, transition: "background .12s" } : {
                minHeight: 52, borderRadius: 12, cursor: "pointer", fontVariantNumeric: "tabular-nums", fontFamily: "var(--mono)", fontSize: 24, fontWeight: 800,
                // The par default, not yet chosen: a dashed outline, so it's clearly a suggestion.
                border: on ? (untouched ? `2px dashed ${MUTED}` : `2px solid ${color}`) : `1px solid ${BORDER}`,
                background: on && !untouched ? `${color}33` : CARD2,
                color: on ? TEXT : MUTED, transition: "background .12s, border-color .12s" }}>
              {v}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Left / right swipes on an element: (onNext, onPrev) for the next and previous
// hole. Vertical scrolling is left alone.
export function useSwipe(onNext, onPrev) {
  const start = useRef(null);
  return {
    onTouchStart: e => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY }; },
    onTouchEnd: e => {
      const s = start.current; start.current = null;
      if (!s) return;
      const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) onNext(); else onPrev();
    },
  };
}
