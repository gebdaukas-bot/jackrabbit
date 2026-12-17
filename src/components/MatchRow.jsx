import { useEffect, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { computeMatchStatus } from "../utils/scoring";
import { cupSidesFor } from "../utils/teams";
import { contrastText, teamOutline, luminance } from "../utils/color";

// A long name as initial + last name ("Raman Ananthanpillai" → "R. Ananthanpillai").
export function shortName(n) {
  if (!n || n.length <= 14) return n;
  const parts = n.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : n;
}

// A tee time without AM/PM ("10:03 AM" → "10:03").
export function clockTime(t) {
  return (t || "").replace(/\s*[ap]\.?m\.?$/i, "");
}

// Strokes received, in brackets: "(4)", "(0)" for none.
export function fmtStrokes(n) {
  return `(${n > 0 ? n : 0})`;
}

const fmtPts = n => (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));

// Width of a string in the app's sans at a size and weight, for fitting names.
let measureEl = null;
export function textWidth(str, size, weight, family) {
  if (typeof document === "undefined") return str.length * size * 0.5;
  // A hidden span, so the 90% font width (font-stretch) counts; canvas ignores it.
  if (!measureEl) {
    measureEl = document.createElement("span");
    measureEl.setAttribute("aria-hidden", "true");
    Object.assign(measureEl.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre", left: "-9999px", top: "0", fontStretch: "90%" });
    document.body.appendChild(measureEl);
  }
  measureEl.style.fontFamily = family || "var(--sans)";
  measureEl.style.fontSize = `${size}px`;
  measureEl.style.fontWeight = String(weight);
  measureEl.textContent = str;
  return measureEl.getBoundingClientRect().width;
}

// How to show a name in `avail` px: the full name if it fits, then initial +
// last name, then the same at 13px, then wrapped at a space or hyphen. A last
// name is never cut off.
export function fitName(name, avail, size = 14, weight = 600, family, small = 13) {
  if (!name) return { text: "TBD", size, wrap: false };
  const w = (t, z) => textWidth(t, z, weight, family);
  if (!avail || w(name, size) <= avail) return { text: name, size, wrap: false };
  const parts = name.trim().split(/\s+/);
  const short = parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : name;
  if (w(short, size) <= avail) return { text: short, size, wrap: false };
  if (w(short, small) <= avail) return { text: short, size: small, wrap: false };
  // Wrapping: keep the initial with the last name when that much fits on a line
  // (only the strokes move down); otherwise break at a space or hyphen.
  const fitsAlone = w(short, small) <= avail + 30;
  return { text: fitsAlone ? short.replace(" ", "\u00a0") : short, size: small, wrap: true };
}

// One match in a round's card (Fairway): the A side left, the B side right, and
// the state in a 78px center column (tee time; live score with "Thru N" and an
// arrow to the leader; or the result). Final: the winner's side filled in its
// color. Live: the leader's side tinted, or outlined when the leader wears white,
// whose tint wouldn't show. Every golfer's strokes in brackets, (0) included.
// 62px tall; names 15px and never cut short of the last name; the score 21px.
export default function MatchRow({ match, teams, onOpen, canEdit = true, round, divider = true, hideTee = false, size = "md" }) {
  const { theme, TEXT, MUTED } = useTheme();
  const sides = cupSidesFor(teams, match);
  const isSingles = !match.player1b;
  const isScramble = (match.format || round?.format) === "Scramble";
  const totalHoles = round?.totalHoles || 18;
  const st = computeMatchStatus(match.scores, sides.teamAShort, sides.teamBShort, match.startHole || 0, totalHoles, round?.pointValue ?? 1, round?.allowExtraHoles || false, match.extra || []);
  const lg = size === "lg";
  const NAME = lg ? 16 : 15, CENTER = lg ? 88 : 78;

  // Strokes off the low man, as scored; a scramble side plays its team strokes.
  const keys = isSingles ? ["hcp1a", "hcp2a"] : ["hcp1a", "hcp1b", "hcp2a", "hcp2b"];
  const low = Math.min(...keys.map(k => Math.round(Number(match[k]) || 0)));
  const scr = side => { const a = Math.round(Number(match.hcp1a) || 0), b = Math.round(Number(match.hcp2a) || 0); return (side === "A" ? a : b) - Math.min(a, b); };
  const strokes = (k, side) => Math.max(0, isScramble ? scr(side) : Math.round(Number(match[k]) || 0) - low);

  // The row's width decides how each name is shown.
  const rowRef = useRef(null);
  const [rowW, setRowW] = useState(0);
  useEffect(() => {
    const el = rowRef.current; if (!el) return;
    const upd = () => setRowW(el.clientWidth); upd();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(upd) : null; ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  // A brief glow when the score changes while you're watching.
  const sig = `${st.state}|${st.shortLabel}|${st.holesPlayed}`;
  const prev = useRef(sig);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (prev.current === sig) return;
    prev.current = sig; setFlash(true);
    const t = setTimeout(() => setFlash(false), 1200);
    return () => clearTimeout(t);
  }, [sig]);

  const final = st.state === "complete" || st.state === "halved";
  const live = st.state === "live" || st.state === "gap" || st.state === "extra";
  const winner = st.state === "complete" ? st.leader : null;
  const leader = live ? st.leader : null;
  const sideW = rowW ? (rowW - CENTER) / 2 - 16 : 0;

  const side = s => {
    const color = s === "A" ? sides.teamAColor : sides.teamBColor;
    const filled = winner === s, lead = leader === s;
    const pale = luminance(color) > 0.8; // white: outline, not a tint
    const ink = filled ? contrastText(color) : TEXT;
    const sub = filled ? `${contrastText(color)}c0` : MUTED;
    const right = s === "B";
    const weight = filled || lead ? 700 : 500;
    const players = s === "A" ? [["player1a", "hcp1a"], ...(isSingles ? [] : [["player1b", "hcp1b"]])] : [["player2a", "hcp2a"], ...(isSingles ? [] : [["player2b", "hcp2b"]])];
    return (
      <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        padding: right ? "6px 12px 6px 4px" : "6px 4px 6px 12px", alignItems: right ? "flex-end" : "flex-start", textAlign: right ? "right" : "left",
        background: filled ? color : lead && !pale ? `color-mix(in srgb, ${color} 24%, transparent)` : "transparent",
        boxShadow: filled ? teamOutline(color, theme) : lead && pale ? "inset 0 0 0 2px #8A938D" : "none" }}>
        {/* The team's color on the outer edge, outlined where it would vanish. */}
        {!filled && <span aria-hidden style={{ position: "absolute", top: 8, bottom: 8, [right ? "right" : "left"]: 0, width: 4, borderRadius: 2, background: color, boxShadow: teamOutline(color, theme) }} />}
        {players.map(([pk, hk]) => {
          const stk = `(${strokes(hk, s)})`;
          const f = fitName(match[pk], sideW ? sideW - textWidth(stk, 12, 500) - 4 : 0, NAME, weight, undefined, 13);
          const sk = <span style={{ color: sub, fontSize: 12, fontWeight: 500, whiteSpace: "nowrap" }}>{stk}</span>;
          // A wrapped name reads name first on both sides, strokes at its end.
          if (f.wrap) return (
            <div key={pk} style={{ fontSize: f.size, lineHeight: "17px", fontWeight: weight, color: ink }}>
              {f.text} {sk}
            </div>
          );
          return (
            <div key={pk} style={{ display: "flex", alignItems: "baseline", gap: 4, maxWidth: "100%", fontSize: f.size, lineHeight: "20px", fontWeight: weight, color: ink }}>
              {right ? <>{sk}<span style={{ whiteSpace: "nowrap" }}>{f.text}</span></> : <><span style={{ whiteSpace: "nowrap" }}>{f.text}</span>{sk}</>}
            </div>
          );
        })}
      </div>
    );
  };

  const c = (() => {
    if (st.state === "pending") return { big: hideTee ? "" : match.teeTime ? clockTime(match.teeTime) : "–", small: isScramble ? "Scramble" : null, quiet: true };
    if (st.state === "halved") return { big: "Halved", small: "Final", word: true };
    if (final) return { big: (st.sublabel || "Won").replace(/\bUP\b/, "up"), small: "Final" };
    const big = st.leader ? `${st.up} up` : "AS";
    if (st.state === "gap") { const n = st.missing?.length || 1; return { big, small: `${n} hole${n === 1 ? "" : "s"} missing`, smallColor: "var(--warn)" }; }
    return { big, small: `Thru ${st.holesPlayed}`, smallColor: "var(--live)" };
  })();
  const arrowColor = leader === "A" ? sides.teamAColor : sides.teamBColor;
  const arrow = leader && <span aria-label={`${leader === "A" ? "left" : "right"} side leads`} style={{ fontSize: 12, color: arrowColor, filter: luminance(arrowColor) < 0.02 || luminance(arrowColor) > 0.8 ? "drop-shadow(0 0 1px #8A938D) drop-shadow(0 0 1px #8A938D)" : "none" }}>{leader === "A" ? "◀" : "▶"}</span>;

  return (
    <div ref={rowRef} onClick={canEdit ? () => onOpen?.(match.id) : undefined} role={canEdit ? "button" : undefined} tabIndex={canEdit ? 0 : undefined}
      onKeyDown={canEdit ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(match.id); } } : undefined}
      aria-label={`${match.player1a || "TBD"}${match.player1b ? ` and ${match.player1b}` : ""} versus ${match.player2a || "TBD"}${match.player2b ? ` and ${match.player2b}` : ""}`}
      style={{ display: "flex", alignItems: "stretch", minHeight: lg ? 72 : 62, cursor: canEdit ? "pointer" : "default", borderBottom: divider ? "1px solid var(--divider)" : "none", animation: flash ? "flash 1.2s ease-out" : "none" }}>
      {side("A")}
      <div style={{ width: CENTER, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", lineHeight: 1.1, padding: "4px 0" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          {leader === "A" && arrow}
          <span key={c.big} style={{ fontSize: c.word || c.quiet ? 15 : (lg ? 24 : 21), fontWeight: c.quiet ? 600 : 800, color: c.quiet ? MUTED : TEXT, whiteSpace: "nowrap", animation: live || final ? "pop .45s ease-out" : "none" }}>{c.big}</span>
          {leader === "B" && arrow}
        </span>
        {c.small && <span style={{ fontSize: 12, color: c.smallColor || MUTED, fontWeight: 500, marginTop: 3, lineHeight: 1.15 }}>{c.small}</span>}
      </div>
      {side("B")}
    </div>
  );
}

// A team's color swatch (real color, outlined where it would vanish).
export function Swatch({ color, size = 10 }) {
  const { theme } = useTheme();
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius:2, background: color, boxShadow: teamOutline(color, theme), flexShrink: 0 }} />;
}

export { fmtPts };

// Hole by hole as a strip, in play order: each played hole in the winning
// side's color, halved grey. Shown in a match's expanded view.
export function HoleStrip({ match, teams, round }) {
  const { theme } = useTheme();
  const sides = cupSidesFor(teams, match);
  const order = Array.from({ length: round?.totalHoles || 18 }, (_, k) => ((match.startHole || 0) + k) % 18);
  return (
    <div aria-hidden style={{ display: "grid", gridTemplateColumns: `repeat(${order.length}, 1fr)`, gap: 2 }}>
      {order.map(i => { const r = match.scores?.[i]; const c = r === "A" ? sides.teamAColor : r === "B" ? sides.teamBColor : null;
        return <span key={i} style={{ height: 8, borderRadius: 2, background: c || (r === "H" ? "var(--faint)" : "var(--sep)"), boxShadow: c ? teamOutline(c, theme) : "none" }} />; })}
    </div>
  );
}
