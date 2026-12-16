import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { netScore, strokesOnHole, computeMatchStatus, GOLD } from "../utils/scoring";
import { contrastText } from "../utils/color";

// Text on a button filled with a team color or gold, readable in either theme.
const onFill = c => c === GOLD ? "var(--on-gold)" : contrastText(c);
import ScoreInput from "./ScoreInput";
import ScorePad, { useSwipe } from "./ScorePad";
import { Swatch } from "./MatchRow";
import { teamOutline } from "../utils/color";
import OverflowMenu from "./OverflowMenu";
import { confirmTap } from "../utils/haptics";
import HcpModal from "./HcpModal";
import HoleToast from "./HoleToast";
import { holeSummary } from "../utils/holeSummary";

export default function HoleEntry({ match, isSingles, course, cup, onSave, onClose, onHoleConfirmed }) {
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, theme } = useTheme();
  const d = null; // trial styles removed
  // A trial style (design/tokens.js), when one is picked: its fonts, sizes and header.
  const Z = d?.size, HD = d ? d.c.header : CARD, HI = d ? d.c.headerInk : TEXT, HM = d ? `${d.c.headerInk}b3` : MUTED;
  const { teamAColor, teamAColorDisp, teamAShort, teamBColor, teamBColorDisp, teamBShort } = cup;

  const startHole = match.startHole || 0; // 0-indexed hole this match tees off on (shotgun/split starts)
  const totalHoles = match.totalHoles || 18; // 9 for a partial (e.g. twilight nine) round
  const playHoles = Array.from({ length: totalHoles }, (_, k) => (startHole + k) % 18); // physical hole indices, in play order
  const status = computeMatchStatus(match.scores, teamAShort, teamBShort, startHole, totalHoles);
  const [hole, setHole] = useState(status.holesPlayed < totalHoles ? (startHole + status.holesPlayed) % 18 : (startHole + totalHoles - 1) % 18);
  const [showHcp, setShowHcp] = useState(false);
  const [showEndEarly, setShowEndEarly] = useState(false);
  const [extraGross, setExtraGross] = useState({ a: course.par[0], b: course.par[0] });
  const [grossScores, setGrossScores] = useState(() =>
    Array.from({ length: 18 }, (_, i) => {
      const parVal = course.par[i];
      const g1a = Array.isArray(match.grossP1a) ? match.grossP1a[i] : null;
      const g1b = Array.isArray(match.grossP1b) ? match.grossP1b[i] : null;
      const g2a = Array.isArray(match.grossP2a) ? match.grossP2a[i] : null;
      const g2b = Array.isArray(match.grossP2b) ? match.grossP2b[i] : null;
      return {
        p1a: g1a != null ? g1a : parVal,
        p1b: g1b != null ? g1b : parVal,
        p2a: g2a != null ? g2a : parVal,
        p2b: g2b != null ? g2b : parVal,
      };
    })
  );

  // Which scores on this hole someone has actually set. A score still at the
  // par default is faded so nobody confirms a hole without entering it.
  const [touched, setTouched] = useState(() => new Set());
  useEffect(() => { setTouched(new Set()); }, [hole]);
  const GROSS = { p1a: "grossP1a", p1b: "grossP1b", p2a: "grossP2a", p2b: "grossP2b" };
  const untouched = k => !touched.has(k) && !(Array.isArray(match[GROSS[k]]) && match[GROSS[k]][hole] != null);
  const touch = k => setTouched(t => (t.has(k) ? t : new Set(t).add(k)));
  // Nobody has changed anything on this hole: say so on the button.
  const allPars = () => (oneScorePerSide ? ["p1a", "p2a"] : ["p1a", "p1b", "p2a", "p2b"]).every(untouched);
  const [toast, setToast] = useState(null);

  const sc = grossScores[hole];
  const setSc = (updater) => setGrossScores(prev => {
    const next = [...prev];
    next[hole] = typeof updater === "function" ? updater(prev[hole]) : updater;
    return next;
  });

  const holeHcp = course.hcp[hole], holePar = course.par[hole];
  const holeYardage = course.yardage?.[hole] || null;
  // Scramble: one score per team; hcp1a/hcp2a store the manually-set team handicaps
  const isScramble = match.format === "Scramble";
  const oneScorePerSide = isSingles || isScramble;
  // Strokes are always taken off the low man: whatever the match stores (strokes
  // off the low man, or a bare index on matches set up before that), the lowest
  // in the match plays off zero and everyone else gets the difference.
  const sides = oneScorePerSide ? [match.hcp1a, match.hcp2a] : [match.hcp1a, match.hcp1b, match.hcp2a, match.hcp2b];
  const lowHcp = Math.min(...sides.map(h => Math.round(Number(h) || 0)));
  const rel = h => Math.round(Number(h) || 0) - lowHcp;
  const hcpA = rel(match.hcp1a), hcpB = rel(match.hcp2a);
  const hcp1b = rel(match.hcp1b), hcp2b = rel(match.hcp2b);
  // Strokes on this hole, allocated over the holes this match actually plays.
  const str = hcp => strokesOnHole(hcp, hole, course, startHole, totalHoles);
  const net1a = netScore(sc.p1a, str(hcpA));
  const net1b = oneScorePerSide ? 99 : netScore(sc.p1b, str(hcp1b));
  const net2a = netScore(sc.p2a, str(hcpB));
  const net2b = oneScorePerSide ? 99 : netScore(sc.p2b, str(hcp2b));
  const teamANet = oneScorePerSide ? net1a : Math.min(net1a, net1b);
  const teamBNet = oneScorePerSide ? net2a : Math.min(net2a, net2b);
  const hw = teamANet < teamBNet ? "A" : teamBNet < teamANet ? "B" : "H";
  const hwColor = hw === "A" ? teamAColor : hw === "B" ? teamBColor : GOLD;
  const hwLabel = hw === "A" ? `${teamAShort} wins · net ${teamANet} vs ${teamBNet}` :
                  hw === "B" ? `${teamBShort} wins · net ${teamBNet} vs ${teamANet}` :
                  `Halved · both net ${teamANet}`;

  const handleConfirm = () => {
    confirmTap();
    // Lets the cup ask about a longest-drive / closest-to-the-pin hole once it's scored.
    const confirmedHole = hole;
    setTimeout(() => onHoleConfirmed?.(confirmedHole), 0);
    const ns = [...match.scores]; ns[hole] = hw;
    const toArr = (existing, newVal) => {
      const arr = Array.isArray(existing) ? [...existing] : Array(18).fill(null);
      arr[hole] = newVal;
      return arr;
    };
    onSave({
      ...match, scores: ns,
      grossP1a: toArr(match.grossP1a, sc.p1a),
      grossP1b: isSingles ? match.grossP1b : toArr(match.grossP1b, sc.p1b),
      grossP2a: toArr(match.grossP2a, sc.p2a),
      grossP2b: isSingles ? match.grossP2b : toArr(match.grossP2b, sc.p2b),
    });
    setToast([{ ...holeSummary(match, ns, hole, startHole, totalHoles), color: hwColor }]);
    const posInRotation = (hole - startHole + 18) % 18;
    if (posInRotation < totalHoles - 1) {
      const nextHole = (hole + 1) % 18;
      const nextPar = course.par[nextHole];
      setHole(nextHole);
      setGrossScores(prev => { const next = [...prev]; next[nextHole] = { p1a: nextPar, p1b: nextPar, p2a: nextPar, p2b: nextPar }; return next; });
    }
  };

  const handleUndo = () => {
    const posInRotation = (hole - startHole + 18) % 18;
    if (posInRotation === 0) return;
    const undoHole = (hole - 1 + 18) % 18;
    const ns = [...match.scores]; ns[undoHole] = null;
    const clearArr = (arr) => { const a = Array.isArray(arr) ? [...arr] : Array(18).fill(null); a[undoHole] = null; return a; };
    onSave({ ...match, scores: ns, grossP1a: clearArr(match.grossP1a), grossP1b: clearArr(match.grossP1b), grossP2a: clearArr(match.grossP2a), grossP2b: clearArr(match.grossP2b) });
    setHole(undoHole);
    const prevPar = course.par[undoHole];
    setGrossScores(prev => { const next = [...prev]; next[undoHole] = { p1a: prevPar, p1b: prevPar, p2a: prevPar, p2b: prevPar }; return next; });
  };

  const cur = computeMatchStatus(match.scores, teamAShort, teamBShort, startHole, totalHoles, 1, match.allowExtraHoles || false, match.extra || []);
  const isComplete = cur.state === "complete" || cur.state === "halved";
  const posInRotation = (hole - startHole + 18) % 18; // count of holes completed before the current one, in this match's play order
  const prevHole = (hole - 1 + 18) % 18;
  const nextNeededHole = (startHole + cur.holesPlayed) % 18; // physical hole still needed to clear a "gap" state
  let runLead = 0;
  for (let k = 0; k < posInRotation; k++) { const i = (startHole + k) % 18; if (match.scores[i] === "A") runLead++; else if (match.scores[i] === "B") runLead--; }
  const runAbs = Math.abs(runLead);
  const runLeader = runLead > 0 ? "A" : runLead < 0 ? "B" : null;


  // Holes in play order; you can move to any hole already scored and the next one.
  const posOf = h => (h - startHole + 18) % 18;
  const reach = Math.min(totalHoles - 1, Math.max(cur.holesPlayed, ...playHoles.map((h, k) => (match.scores[h] != null ? k + 1 : 0))));
  const goPos = k => { if (k >= 0 && k <= reach) setHole(playHoles[k]); };
  const swipe = useSwipe(() => goPos(posOf(hole) + 1), () => goPos(posOf(hole) - 1));
  const disputed = (match.disputes || []).includes(hole);
  const sideColor = side => (side === "A" ? teamAColorDisp : teamBColorDisp);
  const strokesHere = h => str(h);
  const pad = (key, label, h, side) => (
    <ScorePad key={key} label={label} par={holePar} value={sc[key]} color={sideColor(side)} strokes={h} fill={side === "A" ? teamAColor : teamBColor}
      sub={strokesHere(h) > 0 ? `★ ${strokesHere(h) > 1 ? `${strokesHere(h)} strokes` : "stroke"}` : null} accent={strokesHere(h) > 0}
      untouched={untouched(key)} onChange={v => { touch(key); setSc(s => ({ ...s, [key]: v })); }} />
  );
  const statusText = cur.state === "pending" ? "Not started"
    : isComplete ? cur.longLabel + (cur.sublabel ? ` · ${cur.sublabel}` : "")
    : runLeader ? `${runLeader === "A" ? teamAShort : teamBShort} ${runAbs} up thru ${posInRotation}` : `All square thru ${posInRotation}`;

  return (
    <div style={{ position: "fixed", inset: 0, top: "env(safe-area-inset-top)", bottom: "env(safe-area-inset-bottom)", maxWidth: 900, margin: "0 auto", background: BG, zIndex: 200, display: "flex", flexDirection: "column", fontFamily: d?.text, fontVariantNumeric: "tabular-nums" }}>
      <HoleToast items={toast} onDone={() => setToast(null)} />
      {showHcp && (
        <HcpModal match={match} isSingles={isSingles} teamAColor={teamAColor} teamBColor={teamBColor}
          onSave={v => { onSave({ ...match, ...v }); setShowHcp(false); }} onClose={() => setShowHcp(false)} />
      )}
      {showEndEarly && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 24, maxWidth: 320, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: "var(--gold-text)", marginBottom: 6 }}>END MATCH EARLY?</div>
            <div style={{ fontSize: 12, color: TEXT, marginBottom: 6 }}>
              {cur.state === "pending" ? "Match is all square — result will be HALVED." :
               cur.leader ? `${cur.leader === "A" ? teamAShort : teamBShort} leads ${cur.up}UP after ${cur.holesPlayed} holes.` :
               "All square after " + cur.holesPlayed + " holes — result will be HALVED."}
            </div>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 20 }}>Remaining holes will be recorded as halved.</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setShowEndEarly(false)} style={{ flex: 1, padding: "10px", background: "none", border: `1px solid ${BORDER}`, borderRadius: 10, color: MUTED, fontSize: 12, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => {
                const ns = [...match.scores];
                for (const i of playHoles) { if (ns[i] === null || ns[i] === undefined) ns[i] = "H"; }
                onSave({ ...match, scores: ns });
                setShowEndEarly(false); onClose();
              }} style={{ flex: 1, padding: "10px", background: `linear-gradient(135deg,${teamBColor},${teamBColorDisp}66)`, border: `1px solid ${teamBColor}`, borderRadius: 10, color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      {/* Header, one compact row: back, left team, the match status, right team, ⋯. */}
      <div style={{ background: HD, borderBottom: d && d.list !== "ruled" ? "none" : `1px solid ${BORDER}`, flexShrink: 0, color: HI }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4, height: d ? 56 : 52, padding: "0 4px" }}>
          <button onClick={onClose} aria-label="Back" style={{ minWidth: 40, minHeight: 44, background: "none", border: "none", color: d ? HI : "var(--muted2)", fontSize: 26, cursor: "pointer", flexShrink: 0 }}>‹</button>
          {[["A", teamAColor, d ? cup.teamAName || teamAShort : teamAShort, [match.player1a, match.player1b]], null, ["B", teamBColor, d ? cup.teamBName || teamBShort : teamBShort, [match.player2a, match.player2b]]].map((t, i) => t ? (
            <div key={i} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6, justifyContent: t[0] === "B" ? "flex-end" : "flex-start", textAlign: t[0] === "B" ? "right" : "left",
              fontWeight: runLeader === t[0] ? 800 : 600, color: HI }}>
              {t[0] === "A" && <Swatch color={t[1]} size={12} />}
              <span style={{ minWidth: 0, lineHeight: 1.15 }}>
                <span style={{ display: "block", fontSize: Z ? Z.s : 14, fontFamily: d?.display, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t[2]}</span>
                <span style={{ display: "block", fontSize: 12, color: HM, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t[3].filter(Boolean).map(n => n.split(" ").pop()).join(" & ")}</span>
              </span>
              {t[0] === "B" && <Swatch color={t[1]} size={12} />}
            </div>
          ) : (
            <div key={i} style={{ flexShrink: 0, minWidth: 76, textAlign: "center", lineHeight: 1.15 }}>
              <div style={{ fontSize: Z ? Z.l : 16, fontWeight: 800, color: HI, fontFamily: d ? d.display : "var(--mono)", lineHeight: 1, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 3 }}>
                {runLeader === "A" && <span style={{ fontSize: 10, color: teamAColor }}>◀</span>}
                {isComplete ? (cur.state === "halved" ? "Halved" : cur.sublabel) : cur.state === "pending" && !posInRotation ? "–" : runLeader ? `${runAbs} ${d ? "up" : "UP"}` : "AS"}
                {runLeader === "B" && <span style={{ fontSize: 10, color: teamBColor }}>▶</span>}
              </div>
              <div style={{ fontSize: 12, color: d ? HM : isComplete ? "var(--gold-text)" : MUTED, marginTop: d ? 4 : 0 }}>{isComplete ? (d ? "Final" : "final") : posInRotation ? `${d ? "Thru" : "thru"} ${posInRotation}` : (d ? "Not started" : "not started")}</div>
            </div>
          ))}
          <OverflowMenu items={[
            { label: "Edit handicaps", onSelect: () => setShowHcp(true) },
            posInRotation > 0 && { label: `↩ Undo hole ${prevHole + 1}`, onSelect: handleUndo, confirm: { title: `UNDO HOLE ${prevHole + 1}?`, body: "Its scores are cleared and you go back to that hole.", cta: "Undo" } },
            match.scores[hole] != null && { label: disputed ? `Remove the 🚩 on hole ${hole + 1}` : `🚩 Flag hole ${hole + 1} as disputed`, onSelect: () => { const d = match.disputes || []; onSave({ ...match, disputes: disputed ? d.filter(h => h !== hole) : [...d, hole] }); } },
            !isComplete && { label: "End match early", danger: true, onSelect: () => setShowEndEarly(true) },
          ]} />
        </div>
        {/* Which hole: arrows either side, every hole as a strip under it. */}
        <div style={{ display: "flex", alignItems: "center", padding: "0 4px" }}>
          <button onClick={() => goPos(posOf(hole) - 1)} disabled={posOf(hole) === 0} aria-label="Previous hole" style={{ minWidth: 44, minHeight: 40, background: "none", border: "none", color: posOf(hole) === 0 ? (d ? HM : "var(--faint)") : HI, fontSize: 18, cursor: "pointer" }}>◀</button>
          <div style={{ flex: 1, textAlign: "center", whiteSpace: "nowrap" }}>
            <span style={{ fontSize: Z ? Z.l : 20, fontWeight: 800, fontFamily: d?.display, color: HI }}>Hole {hole + 1}</span>{disputed && <span title="Flagged as disputed"> 🚩</span>}
            <span style={{ fontSize: Z ? Z.s : 13, color: HM, marginLeft: 8 }}>Par {holePar} · SI {holeHcp}{holeYardage ? ` · ${holeYardage} yd` : ""}</span>
          </div>
          <button onClick={() => goPos(posOf(hole) + 1)} disabled={posOf(hole) >= reach} aria-label="Next hole" style={{ minWidth: 44, minHeight: 40, background: "none", border: "none", color: posOf(hole) >= reach ? (d ? HM : "var(--faint)") : HI, fontSize: 18, cursor: "pointer" }}>▶</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${playHoles.length}, 1fr)`, gap: 2, padding: "0 10px 8px" }}>
          {playHoles.map((i, k) => {
            const r = match.scores[i];
            const bg = r === "A" ? teamAColor : r === "B" ? teamBColor : r === "H" ? "var(--halved)" : CARD2;
            return <button key={i} onClick={() => goPos(k)} aria-label={`Hole ${i + 1}`} disabled={k > reach}
              style={{ height: 14, padding: 0, border: i === hole ? `2px solid ${d ? HI : GOLD}` : "none", borderRadius: d && !d.radius ? 0 : 3, background: bg, cursor: k > reach ? "default" : "pointer", opacity: k > reach ? 0.5 : 1 }} />;
          })}
        </div>
      </div>

      {/* The hole itself: swipe left or right for the next or previous hole. */}
      <div {...swipe} style={{ flex: 1, overflowY: "auto", padding: d ? "8px 16px" : "4px 14px 12px", touchAction: "pan-y" }}>
        {isComplete && (
          <div style={{ margin: "10px 0 2px", background: `${cur.leader === "A" ? teamAColor : cur.state === "halved" ? "var(--halved)" : teamBColor}22`, border: `1px solid ${cur.leader === "A" ? teamAColor : cur.state === "halved" ? "var(--halved)" : teamBColor}66`, borderRadius: 12, padding: "10px 14px", fontSize: 14, fontWeight: 700, color: TEXT }}>
            🏆 {cur.longLabel}{cur.sublabel ? ` · ${cur.sublabel}` : ""} <span style={{ fontWeight: 400, color: MUTED }}>· you can still add scores</span>
          </div>
        )}
        {cur.state === "gap" && (
          <div style={{ margin: "10px 0 2px", background: "color-mix(in srgb, var(--warn) 13%, transparent)", border: "1px solid color-mix(in srgb, var(--warn) 60%, transparent)", borderRadius: 12, padding: "8px 8px 8px 14px", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1, fontSize: 14, fontWeight: 700, color: "var(--warn)" }}>⚠ {cur.sublabel}</div>
            <button onClick={() => setHole(nextNeededHole)} style={{ minHeight: 44, padding: "0 14px", background: "color-mix(in srgb, var(--warn) 20%, transparent)", border: "1px solid var(--warn)", borderRadius: 10, color: "var(--warn)", fontSize: 14, cursor: "pointer", fontWeight: 800 }}>Hole {nextNeededHole + 1} →</button>
          </div>
        )}
      {cur.state === "extra" && (() => {
        const extraNum = (match.extra?.length || 0) + 1;
        const pPar = course.par[0];
        // Playoff holes are played from hole 1, with strokes as over a full 18.
        const netA = netScore(extraGross.a, strokesOnHole(hcpA, 0, course));
        const netB = netScore(extraGross.b, strokesOnHole(hcpB, 0, course));
        const pw = netA < netB ? "A" : netB < netA ? "B" : "H";
        const pwColor = pw === "A" ? teamAColor : pw === "B" ? teamBColor : GOLD;
        const confirmExtra = () => {
          onSave({
            ...match,
            extra: [...(match.extra || []), pw],
            extraGrossA: [...(match.extraGrossA || []), extraGross.a],
            extraGrossB: [...(match.extraGrossB || []), extraGross.b],
          });
          setExtraGross({ a: pPar, b: pPar });
        };
        const undoExtra = () => onSave({
          ...match,
          extra: (match.extra || []).slice(0, -1),
          extraGrossA: (match.extraGrossA || []).slice(0, -1),
          extraGrossB: (match.extraGrossB || []).slice(0, -1),
        });
        return (
          <div style={{ margin: "10px 12px 0", background: `color-mix(in srgb, var(--accent) 9%, transparent)`, border: `1px solid color-mix(in srgb, var(--accent) 33%, transparent)`, borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 900, color: "var(--gold-text)", marginBottom: 4 }}>PLAYOFF — HOLE {extraNum}</div>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 10 }}>All square through {totalHoles} — sudden death, replaying Hole 1 (par {pPar})</div>
            <div style={{ display: "flex", justifyContent: "space-around", marginBottom: 10 }}>
              <ScoreInput label={match.player1a} hcp={hcpA} value={extraGross.a} onChange={v => setExtraGross(s => ({ ...s, a: v }))} color={teamAColorDisp} par={pPar} />
              <ScoreInput label={match.player2a} hcp={hcpB} value={extraGross.b} onChange={v => setExtraGross(s => ({ ...s, b: v }))} color={teamBColor} par={pPar} />
            </div>
            <button onClick={confirmExtra} style={{ width: "100%", padding: "13px", background: `linear-gradient(135deg,${pwColor},${pwColor}aa)`, border: "none", borderRadius: 12, color: onFill(pwColor), fontWeight: 900, fontSize: 14, cursor: "pointer" }}>
              CONFIRM PLAYOFF HOLE {extraNum} →
            </button>
            {match.extra?.length > 0 && (
              <button onClick={undoExtra} style={{ width: "100%", marginTop: 8, padding: "9px", background: "none", border: `1px solid ${BORDER}`, borderRadius: 10, color: "var(--muted)", fontSize: 12, cursor: "pointer" }}>
                ↩ UNDO PLAYOFF HOLE {extraNum - 1}
              </button>
            )}
          </div>
        );
      })()}
        {cur.state !== "extra" && (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {/* Each team's players together, with the team's color down the side. */}
            {[["A", teamAColor, d ? cup.teamAName || teamAShort : teamAShort], ["B", teamBColor, d ? cup.teamBName || teamBShort : teamBShort]].map(([sd, color, short]) => (
              <div key={sd} style={{ paddingLeft: 12, margin: "6px 0", position: "relative" }}>
                <span aria-hidden style={{ position: "absolute", left: 0, top: 4, bottom: 4, width: 4, borderRadius: 2, background: color, boxShadow: teamOutline(color, theme) }} />
                <div style={{ fontSize: 12, fontWeight: d ? 600 : 800, color: MUTED, letterSpacing: d ? 0 : 0.5, marginTop: 2 }}>{short}</div>
                {isScramble
                  ? pad(sd === "A" ? "p1a" : "p2a", sd === "A" ? (match.player1b ? `${match.player1a} / ${match.player1b}` : match.player1a) : (match.player2b ? `${match.player2a} / ${match.player2b}` : match.player2a), sd === "A" ? hcpA : hcpB, sd)
                  : <>
                    {pad(sd === "A" ? "p1a" : "p2a", sd === "A" ? match.player1a : match.player2a, sd === "A" ? hcpA : hcpB, sd)}
                    {!oneScorePerSide && pad(sd === "A" ? "p1b" : "p2b", sd === "A" ? match.player1b : match.player2b, sd === "A" ? hcp1b : hcp2b, sd)}
                  </>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom, in thumb reach: what the hole comes to, and Confirm. */}
      {cur.state !== "extra" && (
        <div style={{ flexShrink: 0, padding: d ? "8px 16px 16px" : "8px 14px 12px", background: d ? BG : CARD, borderTop: d && d.list !== "ruled" ? "none" : `1px solid ${BORDER}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, minHeight: 20 }}>
            <span style={{ fontSize: Z ? Z.m : 14, fontWeight: 700, color: d ? TEXT : hw === "A" ? teamAColorDisp : hw === "B" ? teamBColorDisp : "var(--gold-text)" }}>{d && hw !== "H" && <Swatch color={hw === "A" ? teamAColor : teamBColor} size={10} />} {hwLabel}</span>
            {(oneScorePerSide ? ["p1a", "p2a"] : ["p1a", "p1b", "p2a", "p2b"]).some(untouched) && <span style={{ fontSize: 12, color: MUTED, textAlign: "right" }}>Faded = par, not yet set</span>}
          </div>
          {cur.state === "gap" && hole !== nextNeededHole
            ? <button onClick={() => setHole(nextNeededHole)} style={{ width: "100%", boxSizing: "border-box", minHeight: 56, background: "color-mix(in srgb, var(--warn) 13%, transparent)", border: "1px solid color-mix(in srgb, var(--warn) 40%, transparent)", borderRadius: 14, color: "var(--warn)", fontWeight: 800, fontSize: 16, cursor: "pointer" }}>⚠ Enter hole {nextNeededHole + 1} first</button>
            : <button onClick={handleConfirm} style={d ? { width: "100%", minHeight: 56, background: d.c.gold, border: "none", borderRadius: d.radius, color: d.c.onGold, fontWeight: 700, fontSize: Z.m, cursor: "pointer" } : { width: "100%", minHeight: 56, background: hwColor, border: "none", borderRadius: 14, color: onFill(hwColor), fontWeight: 800, fontSize: 16, cursor: "pointer", boxShadow: `0 4px 18px ${hwColor}44` }}>{allPars() ? `Confirm all pars · hole ${hole + 1}` : `Confirm hole ${hole + 1}`} →</button>}
        </div>
      )}
    </div>
  );
}
