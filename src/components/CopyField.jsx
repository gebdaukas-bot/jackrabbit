import { useEffect, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { GOLD } from "../utils/scoring";

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  // Older WebViews: copy through a hidden, selected textarea.
  try {
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy"); t.remove(); return ok;
  } catch { return false; }
}

// A link (or code) shown in full and selectable. Tapping it or Copy copies it and
// says so; Share opens the system share sheet where there is one.
export default function CopyField({ value, title, share = true }) {
  const { CARD2, BORDER, TEXT } = useTheme();
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const canShare = share && typeof navigator !== "undefined" && !!navigator.share;

  const copy = async () => {
    if (!(await copyText(value))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  const btn = { padding: "10px 14px", background: CARD2, border: `1px solid ${BORDER}`, borderRadius: 8, color: "var(--gold-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0 };
  return (
    <div>
      <div onClick={copy}
        style={{ padding: "10px 12px", background: CARD2, border: `1px solid ${copied ? GOLD : BORDER}`, borderRadius: 8, fontFamily: "var(--mono)", fontSize: 13, color: TEXT, wordBreak: "break-all", userSelect: "text", WebkitUserSelect: "text", cursor: "pointer" }}>
        {value}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button onClick={copy} style={{ ...btn, flex: 1, color: copied ? "#000" : btn.color, background: copied ? GOLD : CARD2 }}>
          {copied ? "Copied ✓" : "Copy link"}
        </button>
        {canShare && (
          <button onClick={() => navigator.share({ url: value, title }).catch(() => {})} style={{ ...btn, flex: 1 }}>↗ Share</button>
        )}
      </div>
    </div>
  );
}
