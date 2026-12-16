import { useEffect, useRef } from "react";

// A short-lived note at the top of the scoring screen confirming what the last
// hole did: one line per match ({ title, detail, color }).
export default function HoleToast({ items, onDone }) {
  // Callers pass a fresh onDone each render; the timer only restarts for new items.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!items?.length) return;
    const t = setTimeout(() => done.current(), 2800);
    return () => clearTimeout(t);
  }, [items]);
  if (!items?.length) return null;
  return (
    <div onClick={onDone} role="status"
      style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 10px)", left: 12, right: 12, maxWidth: 876, margin: "0 auto", zIndex: 400, display: "flex", flexDirection: "column", gap: 6, animation: "fadeIn .18s ease-out", cursor: "pointer" }}>
      {items.map((it, i) => (
        <div key={i} style={{ background: "var(--card)", border: `1px solid ${it.color || "var(--accent)"}`, borderLeft: `5px solid ${it.color || "var(--accent)"}`, borderRadius: 12, padding: "10px 14px", boxShadow: "0 6px 24px #0008" }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#fff" }}>{it.title}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{it.detail}</div>
        </div>
      ))}
    </div>
  );
}
