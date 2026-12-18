import { useEffect, useId, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { computeMatchStatus } from "../utils/scoring";
import { cupSidesFor } from "../utils/teams";
import { onTeam, teamOutline, tieBlend, teamMark } from "../utils/color";

// A long name as initial + last name ("Bartholomew Ashworth" → "B. Ashworth").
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

// How to show a name on one line in `avail` px, always 15px: the full name if it
// fits, then first initial + last name, then only the first half of a double
// last name ("E. Papadopoulou"), then that cut off with "..." (by CSS).
export function fitName(name, avail, size = 15, weight = 400, family) {
  if (!name) return { text: "TBD", size };
  const w = t => textWidth(t, size, weight, family);
  if (!avail || w(name) <= avail) return { text: name, size };
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return { text: name, size };
  const last = parts.slice(1).join(" ");
  const short = `${parts[0][0]}. ${last}`;
  if (w(short) <= avail) return { text: short, size };
  const half = last.split(/[-\s]/)[0];
  if (half !== last) return { text: `${parts[0][0]}. ${half}`, size };
  return { text: short, size };
}

// A name fitted to `width` px by the same rule as the board's rows (full name,
// "J. Novak", the first half of a double last name, then "..."), for places
// with a fixed width such as the scorecards.
export function FitName({ name, width, size = 14, weight = 500, style }) {
  const f = fitName(name, width, size, weight);
  return <div title={name} style={{ width, fontSize: size, fontWeight: weight, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...style }}>{f.text}</div>;
}

// One match row (Blend), edge to edge: the A side left, the B side right, a thin
// team bar on each outer edge and a 76px center block. A leader, live or final:
// the score and "Thru 9" or "Final" in an arrow block in their shade, pointing at
// them, and their names semibold. Tied or halved: a block pointed at both ends,
// blending from the left team's shade to the right's (tieBlend). Upcoming: only
// the tee time. Every golfer's strokes in brackets, (0) included; 15px, one line.
export default function MatchRow({ match, teams, onOpen, canEdit = true, round, divider = true, hideTee = false, teeLabel = false }) {
  const { TEXT, MUTED } = useTheme();
  const sides = cupSidesFor(teams, match);
  const isSingles = !match.player1b;
  const isScramble = (match.format || round?.format) === "Scramble";
  // A scramble or shamble inside a round of another format (the round heading
  // names the round's own format) is tagged in the center, as in 1.4.
  const fmtTag = match.format && match.format !== round?.format && /^(Scramble|Shamble)$/.test(match.format) ? match.format : null;
  const totalHoles = round?.totalHoles || 18;
  const st = computeMatchStatus(match.scores, sides.teamAShort, sides.teamBShort, match.startHole || 0, totalHoles, round?.pointValue ?? 1, round?.allowExtraHoles || false, match.extra || []);
  const NAME = 15, CENTER = 76, ARROW = 12, NOTCH = 12;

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

  // A brief outline when the score changes while you're watching.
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
  const leader = live ? st.leader : winner;
  const level = (live && !st.leader) || st.state === "halved";
  // Each side: 12px from the edge and only 2px from the center column, so the
  // space beside the center goes to the names ("M. O'Shaughnessy" fits at 390).
  const sideW = rowW ? (rowW - CENTER) / 2 - 12 - 2 : 0;

  const side = s => {
    const color = s === "A" ? sides.teamAColor : sides.teamBColor;
    const lead = leader === s, won = winner === s;
    // On the winner's ribbon: the team's text color (white or #13231B).
    const ink = won ? onTeam(color) : TEXT, sub = won ? onTeam(color) : MUTED;
    const right = s === "B";
    const weight = lead ? 600 : 400;
    const players = s === "A" ? [["player1a", "hcp1a"], ...(isSingles ? [] : [["player1b", "hcp1b"]])] : [["player2a", "hcp2a"], ...(isSingles ? [] : [["player2b", "hcp2b"]])];
    return (
      <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        padding: right ? "6px 12px 6px 2px" : "6px 2px 6px 12px", alignItems: right ? "flex-end" : "flex-start", textAlign: right ? "right" : "left" }}>
        {/* The team's shade as a thin bar on the outer edge. */}
        {!won && <span aria-hidden style={{ position: "absolute", top: 0, bottom: 0, [right ? "right" : "left"]: 0, width: 3, background: teamMark(color), boxShadow: teamOutline(color) }} />}
        {players.map(([pk, hk]) => {
          const stk = `(${strokes(hk, s)})`;
          const f = fitName(match[pk], sideW ? sideW - textWidth(stk, 13, 400) - 4.5 : 0, NAME, weight);
          const sk = <span style={{ color: sub, fontSize: 13, fontWeight: 400, whiteSpace: "nowrap", flexShrink: 0 }}>{stk}</span>;
          const nm = <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{f.text}</span>;
          return (
            <div key={pk} style={{ display: "flex", alignItems: "baseline", gap: 4, maxWidth: "100%", minWidth: 0, fontSize: NAME, lineHeight: "20px", fontWeight: weight, color: ink }}>
              {right ? <>{sk}{nm}</> : <>{nm}{sk}</>}
            </div>
          );
        })}
      </div>
    );
  };

  const c = (() => {
    if (st.state === "pending") return { big: hideTee ? "" : match.teeTime ? clockTime(match.teeTime) : "–", small: teeLabel ? "Tee time" : null, quiet: true };
    if (st.state === "halved") return { big: "Halved", small: "Final", word: true };
    if (final) return { big: (st.sublabel || "Won").replace(/\bUP\b/, "up").replace(/ \(.*\)$/, ""), small: "Final" };
    const big = st.leader ? `${st.up} up` : "Tied";
    if (st.state === "gap") { const n = st.missing?.length || 1; return { big, small: `${n} missing`, warn: true }; }
    if (st.state === "extra") return { big, small: "Playoff" };
    return { big, small: `Thru ${st.holesPlayed}` };
  })();
  // Live leader: the arrow block. A final with a winner: the ribbon (below).
  const liveLead = live ? st.leader : null;
  const block = liveLead === "A" ? sides.teamAColor : liveLead === "B" ? sides.teamBColor : null;
  const ribbonColor = winner === "A" ? sides.teamAColor : winner === "B" ? sides.teamBColor : null;
  const tie = level ? tieBlend(sides.teamAColor, sides.teamBColor) : null;
  const blockInk = block ? onTeam(block) : ribbonColor ? onTeam(ribbonColor) : tie ? tie.text : TEXT;
  const gid = useId().replace(/:/g, "");
  // The arrow block: a pointed shape in the leader's shade, outlined for black.
  // Level: pointed at both ends, the two shades blended across it.
  const arrowShape = (block || tie) && (
    <svg aria-hidden width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0 }}>
      {tie && <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
        <stop offset={tie.s0} stopColor={sides.teamAColor} /><stop offset={tie.s1} stopColor={sides.teamBColor} />
      </linearGradient></defs>}
      <polygon points={tie ? `${ARROW},0 ${100 - ARROW},0 100,50 ${100 - ARROW},100 ${ARROW},100 0,50` : liveLead === "A" ? `${ARROW},0 100,0 100,100 ${ARROW},100 0,50` : `0,0 ${100 - ARROW},0 100,50 ${100 - ARROW},100 0,100`}
        fill={tie ? `url(#${gid})` : block} stroke={(tie ? tie.outline : teamOutline(block) !== "none") ? "#7F8B84" : "none"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );

  return (
    <div ref={rowRef} onClick={canEdit ? () => onOpen?.(match.id) : undefined} role={canEdit ? "button" : undefined} tabIndex={canEdit ? 0 : undefined}
      onKeyDown={canEdit ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(match.id); } } : undefined}
      aria-label={`${match.player1a || "TBD"}${match.player1b ? ` and ${match.player1b}` : ""} versus ${match.player2a || "TBD"}${match.player2b ? ` and ${match.player2b}` : ""}${leader ? `, ${leader === "A" ? "left" : "right"} side leads` : ""}`}
      style={{ position: "relative", display: "flex", alignItems: "stretch", minHeight: 54, cursor: canEdit ? "pointer" : "default", borderBottom: divider ? "1px solid var(--divider)" : "none", animation: flash ? "flash 1.2s ease-out" : "none" }}>
      {ribbonColor && <Ribbon color={ribbonColor} side={winner} center={CENTER} />}
      {side("A")}
      <div style={{ position: "relative", width: CENTER, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", lineHeight: 1.1, padding: tie ? "4px 6px" : winner === "A" ? `4px ${NOTCH}px 4px 0` : winner === "B" ? `4px 0 4px ${NOTCH}px` : liveLead === "A" ? "4px 0 4px 8px" : liveLead === "B" ? "4px 8px 4px 0" : "4px 0" }}>
        {arrowShape}
        <span key={c.big} style={{ position: "relative", fontSize: c.word || c.quiet ? 16 : 19, fontWeight: c.quiet ? 500 : 700, color: blockInk, whiteSpace: "nowrap", animation: live || final ? "pop .45s ease-out" : "none" }}>{c.big}</span>
        {c.small && <span style={{ position: "relative", fontSize: 12, color: block || tie || ribbonColor ? blockInk : MUTED, fontWeight: c.warn ? 600 : 400, marginTop: 2, lineHeight: 1.15 }}>{c.small}</span>}
        {fmtTag && <span style={{ position: "relative", fontSize: 12, color: block || tie || ribbonColor ? blockInk : MUTED, opacity: block || tie || ribbonColor ? 0.9 : 1, marginTop: 1, lineHeight: 1.15 }}>{fmtTag}</span>}
      </div>
      {side("B")}
    </div>
  );
}

// A finished match's ribbon (Blend): one shape in the winner's shade from the
// outer edge of their side, behind their names, through the center block, at
// full row height, with a 12px V notch cut into the end facing the loser. At
// 390px with a left winner its corners are (0,0) (232.5,0) (220.5,27) (232.5,54)
// (0,54): the center block ends at 50% + 38px. Black gets a 1px #7F8B84 outline
// (a second, 1px-inset shape over a grey one).
const NOTCH_PX = 12;
function Ribbon({ color, side, center }) {
  const w = `calc(50% + ${center / 2}px - 0.5px)`;
  const shape = inset => side === "A"
    ? `polygon(${inset}px ${inset}px, calc(100% - ${inset}px) ${inset}px, calc(100% - ${NOTCH_PX + inset}px) 50%, calc(100% - ${inset}px) calc(100% - ${inset}px), ${inset}px calc(100% - ${inset}px))`
    : `polygon(${inset}px ${inset}px, calc(100% - ${inset}px) ${inset}px, calc(100% - ${inset}px) calc(100% - ${inset}px), ${inset}px calc(100% - ${inset}px), ${NOTCH_PX + inset}px 50%)`;
  const outlined = teamOutline(color) !== "none";
  const base = { position: "absolute", top: 0, bottom: 0, width: w, [side === "A" ? "left" : "right"]: 0, pointerEvents: "none" };
  return (
    <>
      {outlined && <span aria-hidden style={{ ...base, background: "#7F8B84", clipPath: shape(0) }} />}
      <span aria-hidden style={{ ...base, background: color, clipPath: shape(outlined ? 1 : 0) }} />
    </>
  );
}

// A team's color swatch (real color, outlined where it would vanish).
export function Swatch({ color, size = 10, surface = "bg" }) {
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius: 2, background: teamMark(color, surface), boxShadow: teamOutline(color), flexShrink: 0 }} />;
}

export { fmtPts };

// Hole by hole as a strip, in play order: each played hole in the winning
// side's shade, halved in the halved shade, unplayed outlined.
export function HoleStrip({ match, teams, round }) {
  const sides = cupSidesFor(teams, match);
  const order = Array.from({ length: round?.totalHoles || 18 }, (_, k) => ((match.startHole || 0) + k) % 18);
  return (
    <div aria-hidden style={{ display: "grid", gridTemplateColumns: `repeat(${order.length}, 1fr)`, gap: 2 }}>
      {order.map(i => { const r = match.scores?.[i]; const c = r === "A" ? sides.teamAColor : r === "B" ? sides.teamBColor : null;
        return <span key={i} style={{ height: 8, borderRadius: 1, background: c ? teamMark(c) : r === "H" ? "var(--halved)" : "transparent", boxShadow: c ? teamOutline(c) : r === "H" ? "none" : "inset 0 0 0 1px var(--divider)" }} />; })}
    </div>
  );
}
