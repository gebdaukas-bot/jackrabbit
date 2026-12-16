import { useEffect, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { computeMatchStatus } from "../utils/scoring";
import { cupSidesFor } from "../utils/teams";
import { contrastText, teamOutline } from "../utils/color";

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

const fmtPts = n => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));

// One match on the board: the A side left-aligned, the B side right-aligned, and
// the state in a fixed center column (tee time, live score and "thru N", or the
// result). A final match fills the winner's side in its team color, a live one
// tints the leader's side. 64px for 2v2, 48px for singles; rows sit in one list
// with thin dividers. `highlight` draws the gold "your match" outline.
export default function MatchRow({ match, teams, onOpen, canEdit = true, round, highlight = false, divider = true }) {
  const { theme, TEXT, MUTED } = useTheme();
  const sides = cupSidesFor(teams, match);
  const isSingles = !match.player1b;
  const format = match.format || round?.format;
  const isScramble = format === "Scramble";
  const totalHoles = round?.totalHoles || 18;
  const st = computeMatchStatus(match.scores, sides.teamAShort, sides.teamBShort, match.startHole || 0, totalHoles, round?.pointValue ?? 1, round?.allowExtraHoles || false, match.extra || []);

  // Strokes off the low man, as scored; a scramble side plays its team strokes.
  const keys = isSingles ? ["hcp1a", "hcp2a"] : ["hcp1a", "hcp1b", "hcp2a", "hcp2b"];
  const low = Math.min(...keys.map(k => Math.round(Number(match[k]) || 0)));
  const scr = side => { const a = Math.round(Number(match.hcp1a) || 0), b = Math.round(Number(match.hcp2a) || 0); return (side === "A" ? a : b) - Math.min(a, b); };
  const strokes = (k, side) => (isScramble ? scr(side) : Math.round(Number(match[k]) || 0) - low);

  // A brief glow when the score changes while you're watching.
  const sig = `${st.state}|${st.shortLabel}|${st.holesPlayed}`;
  const prev = useRef(sig);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (prev.current === sig) return;
    prev.current = sig;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1200);
    return () => clearTimeout(t);
  }, [sig]);

  const final = st.state === "complete" || st.state === "halved";
  const live = st.state === "live" || st.state === "gap" || st.state === "extra";
  const winner = st.state === "complete" ? st.leader : null;
  const leader = live ? st.leader : null;

  const side = s => {
    const color = s === "A" ? sides.teamAColor : sides.teamBColor;
    const filled = winner === s, tinted = leader === s;
    const ink = filled ? contrastText(color) : TEXT;
    const sub = filled ? `${contrastText(color)}bb` : MUTED;
    const players = s === "A" ? [["player1a", "hcp1a"], ...(isSingles ? [] : [["player1b", "hcp1b"]])] : [["player2a", "hcp2a"], ...(isSingles ? [] : [["player2b", "hcp2b"]])];
    const right = s === "B";
    return (
      <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        padding: right ? "0 12px 0 8px" : "0 8px 0 12px", textAlign: right ? "right" : "left",
        background: filled ? color : tinted ? `${color}30` : "transparent", boxShadow: filled ? teamOutline(color, theme) : "none" }}>
        {/* The team's color on the outer edge, outlined if it would vanish. */}
        {!filled && <span aria-hidden style={{ position: "absolute", top: 6, bottom: 6, [right ? "right" : "left"]: 0, width: 4, borderRadius: 2, background: color, boxShadow: teamOutline(color, theme) }} />}
        {players.map(([pk, hk]) => {
          const name = <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{shortName(match[pk]) || "TBD"}</span>;
          const stk = <span style={{ color: sub, fontSize: 12, fontFamily: "var(--mono)", flexShrink: 0 }}>{fmtStrokes(strokes(hk, s))}</span>;
          return (
            <div key={pk} style={{ display: "flex", alignItems: "baseline", gap: 4, justifyContent: right ? "flex-end" : "flex-start", minWidth: 0,
              fontSize: 14, lineHeight: "20px", fontWeight: filled || tinted ? 700 : 500, color: ink }}>
              {right ? <>{stk}{name}</> : <>{name}{stk}</>}
            </div>
          );
        })}
      </div>
    );
  };

  // The center column.
  const center = (() => {
    if (st.state === "pending") return { big: match.teeTime ? clockTime(match.teeTime) : "—", small: isScramble ? "scramble" : null, color: TEXT };
    if (st.state === "halved") return { big: "AS", small: "halved", color: TEXT };
    if (final) return { big: st.sublabel || "WIN", small: "final", color: TEXT };
    const big = st.leader ? `${st.up} UP` : "AS";
    if (st.state === "gap") return { big, small: "missing", color: TEXT, smallColor: "var(--warn)" };
    return { big, small: `thru ${st.holesPlayed}`, color: TEXT, smallColor: "var(--live)" };
  })();

  return (
    <div onClick={canEdit ? () => onOpen?.(match.id) : undefined} role={canEdit ? "button" : undefined} tabIndex={canEdit ? 0 : undefined}
      onKeyDown={canEdit ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(match.id); } } : undefined}
      aria-label={`${match.player1a || "TBD"}${match.player1b ? ` and ${match.player1b}` : ""} versus ${match.player2a || "TBD"}${match.player2b ? ` and ${match.player2b}` : ""}`}
      style={{ display: "flex", alignItems: "stretch", minHeight: isSingles ? 48 : 64, cursor: canEdit ? "pointer" : "default",
        borderBottom: divider ? "1px solid var(--sep)" : "none", outline: highlight ? "2px solid #C4A44A" : "none", outlineOffset: -2,
        animation: flash ? "flash 1.2s ease-out" : "none" }}>
      {side("A")}
      <div style={{ width: 76, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1 }}>
        <span key={center.big} style={{ fontSize: center.big.length > 5 ? 16 : 20, fontWeight: 800, color: center.color, fontFamily: "var(--mono)", whiteSpace: "nowrap", animation: live || final ? "pop .45s ease-out" : "none" }}>{center.big}</span>
        {center.small && <span style={{ fontSize: 12, color: center.smallColor || MUTED, fontWeight: 600, whiteSpace: "nowrap", marginTop: 2, display: "inline-flex", alignItems: "center", gap: 4 }}>
          {st.state === "live" && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--live)", animation: "pulse 1.5s infinite" }} />}{center.small}
        </span>}
      </div>
      {side("B")}
    </div>
  );
}

// A team's color swatch (real color, outlined where it would vanish).
export function Swatch({ color, size = 10 }) {
  const { theme } = useTheme();
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius: 3, background: color, boxShadow: teamOutline(color, theme), flexShrink: 0 }} />;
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
