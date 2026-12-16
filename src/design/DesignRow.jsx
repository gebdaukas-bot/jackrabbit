import { useEffect, useRef, useState } from "react";
import { computeMatchStatus } from "../utils/scoring";
import { cupSidesFor } from "../utils/teams";
import { contrastText, teamOutline, luminance } from "../utils/color";
import { fitName, textWidth, clockTime } from "../components/MatchRow";

// A match on the board in one of the trial styles (design/tokens.js). Same
// content and rules as MatchRow: left team, center status, right team; the
// winner's side filled in its color, a live leader tinted with an arrow; every
// golfer's strokes in brackets, (0) included. `t` is the style's tokens.
export default function DesignRow({ t, match, teams, round, onOpen, hideTee = false, last = false, inGroup = false, size = "md" }) {
  const c = t.c, S = t.size;
  const sides = cupSidesFor(teams, match);
  const isSingles = !match.player1b;
  const isScramble = (match.format || round?.format) === "Scramble";
  const st = computeMatchStatus(match.scores, sides.teamAShort, sides.teamBShort, match.startHole || 0, round?.totalHoles || 18, round?.pointValue ?? 1, round?.allowExtraHoles || false, match.extra || []);
  const keys = isSingles ? ["hcp1a", "hcp2a"] : ["hcp1a", "hcp1b", "hcp2a", "hcp2b"];
  const low = Math.min(...keys.map(k => Math.round(Number(match[k]) || 0)));
  const scr = side => { const a = Math.round(Number(match.hcp1a) || 0), b = Math.round(Number(match.hcp2a) || 0); return (side === "A" ? a : b) - Math.min(a, b); };
  const strokes = (k, side) => Math.max(0, isScramble ? scr(side) : Math.round(Number(match[k]) || 0) - low);
  const lg = size === "lg";

  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => setW(el.clientWidth); upd();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(upd) : null; ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  // A changed score glows once.
  const sig = `${st.state}|${st.shortLabel}|${st.holesPlayed}`;
  const prev = useRef(sig); const [flash, setFlash] = useState(false);
  useEffect(() => { if (prev.current === sig) return; prev.current = sig; setFlash(true); const x = setTimeout(() => setFlash(false), 1200); return () => clearTimeout(x); }, [sig]);

  const final = st.state === "complete" || st.state === "halved";
  const live = ["live", "gap", "extra"].includes(st.state);
  const winner = st.state === "complete" ? st.leader : null;
  const leader = live ? st.leader : null;
  const center = lg ? 88 : 72;
  const pad = 12;
  const sideW = w ? (w - center) / 2 - pad - 8 : 0;
  const tint = col => {
    const l = luminance(col);
    if (t.theme !== "light" && l < 0.02) return "rgba(255,255,255,0.14)";
    if (t.theme === "light" && l > 0.8) return "rgba(0,0,0,0.07)";
    return `${col}${t.theme === "light" ? "33" : "45"}`;
  };

  const side = s => {
    const col = s === "A" ? sides.teamAColor : sides.teamBColor;
    const filled = winner === s, lead = leader === s;
    const ink = filled ? contrastText(col) : c.text, sub = filled ? `${contrastText(col)}c0` : c.muted;
    const weight = filled || lead ? t.weight.lead : t.weight.name;
    const right = s === "B";
    const ps = s === "A" ? [["player1a", "hcp1a"], ...(isSingles ? [] : [["player1b", "hcp1b"]])] : [["player2a", "hcp2a"], ...(isSingles ? [] : [["player2b", "hcp2b"]])];
    return (
      <div className={`ds-side ds-side-${right ? "b" : "a"}`} style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        padding: right ? `8px ${pad}px 8px 8px` : `8px 8px 8px ${pad}px`, background: filled ? col : lead ? tint(col) : "transparent",
        boxShadow: filled ? teamOutline(col, t.theme) : "none", color: ink }}>
        {!filled && <span aria-hidden style={{ position: "absolute", top: t.radius ? 10 : 0, bottom: t.radius ? 10 : 0, [right ? "right" : "left"]: 0, width: lead ? 6 : 4, borderRadius: t.radius ? 2 : 0, background: col, boxShadow: teamOutline(col, t.theme) }} />}
        {ps.map(([pk, hk]) => {
          const stk = `(${strokes(hk, s)})`;
          const f = fitName(match[pk], sideW ? sideW - textWidth(stk, S.s, 500, t.text) - 4 : 0, lg ? S.m + 1 : S.m, weight, t.display, S.s);
          const sk = <span style={{ fontFamily: t.text, fontSize: S.s, color: sub, fontWeight: 500, whiteSpace: "nowrap" }}>{stk}</span>;
          const nm = <span style={{ fontSize: f.size, whiteSpace: f.wrap ? "normal" : "nowrap" }}>{f.text}</span>;
          return (
            <div key={pk} className="ds-name" style={{ display: f.wrap ? "block" : "flex", alignItems: "baseline", gap: 4, fontFamily: t.display, fontWeight: weight, lineHeight: f.wrap ? 1.15 : 1.25, minWidth: 0 }}>
              {right ? <>{sk}{f.wrap ? " " : null}{nm}</> : <>{nm}{f.wrap ? " " : null}{sk}</>}
            </div>
          );
        })}
      </div>
    );
  };

  const cen = (() => {
    if (st.state === "pending") return { big: hideTee ? "" : match.teeTime ? clockTime(match.teeTime) : "–", small: isScramble ? "Scramble" : null, quiet: true };
    if (st.state === "halved") return { big: "Halved", small: null, word: true };
    if (final) return { big: (st.sublabel || "Won").replace(/\bUP\b/, "up"), small: "Final" };
    const big = st.leader ? `${st.up} up` : "AS";
    if (st.state === "gap") { const n = st.missing?.length || 1; return { big, small: `${n} hole${n === 1 ? "" : "s"} missing`, smallColor: c.warn, word: !st.leader }; }
    return { big, small: `Thru ${st.holesPlayed}`, smallColor: c.live, word: !st.leader };
  })();
  const arrowCol = leader === "A" ? sides.teamAColor : sides.teamBColor;
  const arrow = leader && <span aria-label={`${leader === "A" ? "left" : "right"} side leads`} style={{ fontSize: S.s, color: arrowCol, filter: t.theme !== "light" && luminance(arrowCol) < 0.02 ? "drop-shadow(0 0 1px #fff)" : "none" }}>{leader === "A" ? "◀" : "▶"}</span>;

  const shape = t.list === "cards" ? { borderRadius: t.radius, overflow: "hidden", background: c.surface }
    : t.list === "blocks" ? { background: c.surface }
    : { background: "transparent", borderBottom: last ? "none" : `1px solid ${inGroup ? `${c.divider}99` : c.divider}` };

  return (
    <div ref={ref} role="button" tabIndex={0} onClick={() => onOpen?.(match.id)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(match.id); } }}
      aria-label={`${match.player1a || "TBD"}${match.player1b ? ` and ${match.player1b}` : ""} versus ${match.player2a || "TBD"}${match.player2b ? ` and ${match.player2b}` : ""}`}
      className="ds-row" style={{ display: "flex", alignItems: "stretch", minHeight: lg ? (isSingles ? 64 : 88) : (isSingles ? 48 : 64), cursor: "pointer", fontVariantNumeric: "tabular-nums", animation: flash ? "flash 1.2s ease-out" : "none", ...shape }}>
      {side("A")}
      <div style={{ width: center, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "4px 0" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          {leader === "A" && arrow}
          <span key={cen.big} style={{ fontFamily: t.display, fontWeight: t.weight.score, fontSize: cen.word || cen.big.length > 5 ? S.m : (lg ? S.l + 4 : S.l), lineHeight: 1, color: cen.quiet ? c.muted : c.text, whiteSpace: "nowrap", animation: live || final ? "pop .45s ease-out" : "none" }}>{cen.big}</span>
          {leader === "B" && arrow}
        </span>
        {cen.small && <span style={{ fontFamily: t.text, fontSize: S.s, color: cen.smallColor || c.muted, marginTop: 4, lineHeight: 1.1 }}>{cen.small}</span>}
      </div>
      {side("B")}
    </div>
  );
}
