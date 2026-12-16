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

const fmtPts = n => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));

// Width of a string in the app's sans at a size and weight, for fitting names.
let measureCtx = null;
export function textWidth(str, size, weight, family) {
  if (typeof document === "undefined") return str.length * size * 0.55;
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
  measureCtx.font = `${weight} ${size}px ${family || getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(str).width;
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

// Tint for a live leader's side: clearly visible for any team color, including
// black on the dark theme and white on the light one.
function leaderTint(color, theme) {
  const l = luminance(color);
  if (theme !== "light" && l < 0.02) return "rgba(255,255,255,0.13)";
  if (theme === "light" && l > 0.8) return "rgba(13,25,41,0.08)";
  return `${color}${theme === "light" ? "2e" : "40"}`;
}

// One match on the board: the A side left-aligned, the B side right-aligned, and
// the state in a fixed center column (tee time, live score and "thru N", or the
// result). A final match fills the winner's side in its team color, a live one
// tints and bolds the leader's side with an arrow pointing to it. 64px for 2v2,
// 48px for singles (size "lg" is the bigger My Match version). `hideTee`: the
// second single of a group, whose tee time shows on the row above.
export default function MatchRow({ match, teams, onOpen, canEdit = true, round, divider = true, size = "md", hideTee = false, dividerStyle = "solid" }) {
  const { theme, TEXT, MUTED } = useTheme();
  const sides = cupSidesFor(teams, match);
  const isSingles = !match.player1b;
  const format = match.format || round?.format;
  const isScramble = format === "Scramble";
  const totalHoles = round?.totalHoles || 18;
  const st = computeMatchStatus(match.scores, sides.teamAShort, sides.teamBShort, match.startHole || 0, totalHoles, round?.pointValue ?? 1, round?.allowExtraHoles || false, match.extra || []);
  const lg = size === "lg";
  const base = lg ? 16 : 14, center = lg ? 72 : 64;

  // Strokes off the low man, as scored; a scramble side plays its team strokes.
  const keys = isSingles ? ["hcp1a", "hcp2a"] : ["hcp1a", "hcp1b", "hcp2a", "hcp2b"];
  const low = Math.min(...keys.map(k => Math.round(Number(match[k]) || 0)));
  const scr = side => { const a = Math.round(Number(match.hcp1a) || 0), b = Math.round(Number(match.hcp2a) || 0); return (side === "A" ? a : b) - Math.min(a, b); };
  const strokes = (k, side) => (isScramble ? scr(side) : Math.round(Number(match[k]) || 0) - low);

  // The row's width decides how each name is shown.
  const rowRef = useRef(null);
  const [rowW, setRowW] = useState(0);
  useEffect(() => {
    const el = rowRef.current; if (!el) return;
    const upd = () => setRowW(el.clientWidth);
    upd();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(upd) : null; ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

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
  const sideW = rowW ? (rowW - center) / 2 - 20 : 0; // minus the side's padding

  const side = s => {
    const color = s === "A" ? sides.teamAColor : sides.teamBColor;
    const filled = winner === s, tinted = leader === s;
    const ink = filled ? contrastText(color) : TEXT;
    const sub = filled ? `${contrastText(color)}bb` : MUTED;
    const players = s === "A" ? [["player1a", "hcp1a"], ...(isSingles ? [] : [["player1b", "hcp1b"]])] : [["player2a", "hcp2a"], ...(isSingles ? [] : [["player2b", "hcp2b"]])];
    const right = s === "B";
    const weight = filled || tinted ? 700 : 500;
    return (
      <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        padding: right ? "6px 12px 6px 8px" : "6px 8px 6px 12px", textAlign: right ? "right" : "left",
        background: filled ? color : tinted ? leaderTint(color, theme) : "transparent", boxShadow: filled ? teamOutline(color, theme) : "none" }}>
        {/* The team's color on the outer edge (wider for the leader), outlined if it would vanish. */}
        {!filled && <span aria-hidden style={{ position: "absolute", top: 6, bottom: 6, [right ? "right" : "left"]: 0, width: tinted ? 6 : 4, borderRadius: 2, background: color, boxShadow: teamOutline(color, theme) }} />}
        {players.map(([pk, hk]) => {
          const n = strokes(hk, s);
          const stk = `(${Math.max(0, n)})`; // every golfer shows strokes, (0) included
          const stkW = stk ? textWidth(stk, 12, 500) + 4 : 0;
          const f = fitName(match[pk], sideW ? sideW - stkW : 0, base, weight === 700 ? 700 : 500);
          const sk = stk && <span style={{ color: sub, fontSize: 12, fontFamily: "var(--mono)", whiteSpace: "nowrap" }}>{stk}</span>;
          // Wrapped names flow as text, so the strokes stay right beside the name.
          if (f.wrap) return (
            <div key={pk} style={{ fontSize: f.size, lineHeight: "16px", fontWeight: weight, color: ink, overflowWrap: "normal", hyphens: "manual" }}>
              {right ? <>{sk} {f.text}</> : <>{f.text} {sk}</>}
            </div>
          );
          const name = <span style={{ fontSize: f.size, lineHeight: "20px", whiteSpace: "nowrap", minWidth: 0 }}>{f.text}</span>;
          return (
            <div key={pk} style={{ display: "flex", alignItems: "baseline", gap: 4, justifyContent: right ? "flex-end" : "flex-start", minWidth: 0, fontWeight: weight, color: ink }}>
              {right ? <>{sk}{name}</> : <>{name}{sk}</>}
            </div>
          );
        })}
      </div>
    );
  };

  // The center column.
  const c = (() => {
    if (st.state === "pending") return { big: hideTee ? "" : match.teeTime ? clockTime(match.teeTime) : "—", small: isScramble ? "scramble" : null };
    if (st.state === "halved") return { big: "Halved", small: null };
    if (final) return { big: st.sublabel || "WIN", small: "final" };
    const big = st.leader ? `${st.up} UP` : "AS";
    if (st.state === "gap") { const n = st.missing?.length || 1; return { big, small: `${n} hole${n === 1 ? "" : "s"} missing`, smallColor: "var(--warn)" }; }
    return { big, small: `thru ${st.holesPlayed}`, smallColor: "var(--live)" };
  })();
  const arrow = leader && <span aria-label={`${leader === "A" ? "left" : "right"} side leads`} style={{ fontSize: 10, color: leader === "A" ? sides.teamAColor : sides.teamBColor, filter: luminance(leader === "A" ? sides.teamAColor : sides.teamBColor) < 0.02 && theme !== "light" ? "drop-shadow(0 0 1px #fff)" : "none" }}>{leader === "A" ? "◀" : "▶"}</span>;

  return (
    <div ref={rowRef} onClick={canEdit ? () => onOpen?.(match.id) : undefined} role={canEdit ? "button" : undefined} tabIndex={canEdit ? 0 : undefined}
      onKeyDown={canEdit ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(match.id); } } : undefined}
      aria-label={`${match.player1a || "TBD"}${match.player1b ? ` and ${match.player1b}` : ""} versus ${match.player2a || "TBD"}${match.player2b ? ` and ${match.player2b}` : ""}`}
      style={{ display: "flex", alignItems: "stretch", minHeight: lg ? (isSingles ? 60 : 80) : (isSingles ? 48 : 64), cursor: canEdit ? "pointer" : "default",
        borderBottom: divider ? `1px ${dividerStyle} var(--sep)` : "none", animation: flash ? "flash 1.2s ease-out" : "none" }}>
      {side("A")}
      <div style={{ width: center, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
          {leader === "A" && arrow}
          <span key={c.big} style={{ fontSize: c.big.length > 5 ? (lg ? 16 : 14) : (lg ? 24 : 20), fontWeight: 800, color: TEXT, fontFamily: "var(--mono)", whiteSpace: "nowrap", animation: live || final ? "pop .45s ease-out" : "none" }}>{c.big}</span>
          {leader === "B" && arrow}
        </span>
        {c.small && <span style={{ fontSize: 12, color: c.smallColor || MUTED, fontWeight: 600, marginTop: 2, textAlign: "center", lineHeight: 1.15 }}>{c.small}</span>}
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
