import { useState } from "react";
import { useTheme } from "../context/ThemeContext";

// A "⋯" button for the rarely-used, easy-to-regret actions on a scoring screen
// (undo a hole, end a match early). Every item asks before it acts: either its
// own `confirm` text here, or by opening the caller's confirm (`opensConfirm`).
// items: [{ label, onSelect, danger?, confirm?: { title, body, cta } }]
export default function OverflowMenu({ items }) {
  const { CARD, BORDER, TEXT, MUTED, design } = useTheme();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(null);
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const pick = it => { setOpen(false); if (it.confirm) setAsking(it); else it.onSelect(); };
  return (
    <>
      <button onClick={() => setOpen(o => !o)} aria-label="More actions" aria-expanded={open}
        style={{ minWidth: 44, minHeight: 44, background: "none", border: design ? "none" : `1px solid ${BORDER}`, borderRadius: 8, color: design ? "inherit" : "var(--muted2)", fontSize: 20, lineHeight: 1, cursor: "pointer", flexShrink: 0 }}>⋯</button>
      {open && (
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 290 }}>
          <div onClick={e => e.stopPropagation()} role="menu"
            style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 64px)", right: "max(12px, calc((100vw - 900px) / 2 + 12px))", minWidth: 220, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, boxShadow: "0 10px 30px #0008", overflow: "hidden" }}>
            {shown.map((it, i) => (
              <button key={i} role="menuitem" onClick={() => pick(it)}
                style={{ display: "block", width: "100%", minHeight: 48, padding: "0 16px", textAlign: "left", background: "none", border: "none", borderTop: i ? `1px solid ${BORDER}` : "none", color: it.danger ? "#e74c3c" : TEXT, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                {it.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {asking && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 24, maxWidth: 320, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: "var(--gold-text)", marginBottom: 6, fontFamily: "var(--mono)" }}>{asking.confirm.title}</div>
            {asking.confirm.body && <div style={{ fontSize: 12, color: MUTED, marginBottom: 20 }}>{asking.confirm.body}</div>}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setAsking(null)} style={{ flex: 1, minHeight: 44, background: "none", border: `1px solid ${BORDER}`, borderRadius: 10, color: MUTED, fontSize: 14, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => { const it = asking; setAsking(null); it.onSelect(); }}
                style={{ flex: 1, minHeight: 44, background: asking.danger ? "#c0392b" : "#C4A44A", border: "none", borderRadius: 10, color: asking.danger ? "#fff" : "#1a1405", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>{asking.confirm.cta}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
