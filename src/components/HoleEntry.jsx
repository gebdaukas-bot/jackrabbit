import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { netScore, strokesOnHole, computeMatchStatus, sentenceLabel } from "../utils/scoring";
import { contrastText } from "../utils/color";

import ScoreInput from "./ScoreInput";
import OverflowMenu from "./OverflowMenu";
import { confirmTap } from "../utils/haptics";
import { teamOutline, teamMark } from "../utils/color";
import HcpModal from "./HcpModal";
import HoleToast from "./HoleToast";
import { holeSummary } from "../utils/holeSummary";

import Icon from "./Icon";
export default function HoleEntry({ match, isSingles, course, cup, onSave, onClose, onHoleConfirmed }) {
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, theme } = useTheme();
  const { teamAColor, teamAColorDisp, teamAShort, teamAName, teamBColor, teamBColorDisp, teamBShort, teamBName } = cup;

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
  const hwColor = hw === "A" ? teamAColor : hw === "B" ? teamBColor : "var(--halved)";
  const nameA = teamAName || teamAShort, nameB = teamBName || teamBShort;
  const hwLabel = hw === "A" ? `${nameA} win the hole · net ${teamANet} v ${teamBNet}` :
                  hw === "B" ? `${nameB} win the hole · net ${teamBNet} v ${teamANet}` :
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

  const keys = oneScorePerSide ? ["p1a", "p2a"] : ["p1a", "p1b", "p2a", "p2b"];
  const noneTouched = keys.every(untouched);
  const disputed = (match.disputes || []).includes(hole);
  const last = n => (n || "").trim().split(/\s+/).pop();
  const input = (key, label, h, color) => (
    <ScoreInput key={key} label={label} hcp={h} strokes={str(h)} value={sc[key]} par={holePar} color={color}
      untouched={untouched(key)} onChange={v => { touch(key); setSc(s => ({ ...s, [key]: v })); }} />
  );
  const teamCard = (side) => {
    const A = side === "A", color = A ? teamAColor : teamBColor, name = A ? nameA : nameB;
    const best = A ? teamANet : teamBNet;
    return (
      <div style={{ border: "1px solid var(--divider)", borderRadius: 2, padding: "10px 12px 12px", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: teamMark(color), boxShadow: teamOutline(color), flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
          {!isSingles && <span style={{ fontSize: 13, color: MUTED, whiteSpace: "nowrap" }}>Best net <b style={{ color: TEXT, fontWeight: 600 }}>{noneTouched ? "–" : best}</b></span>}
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {isScramble
            ? input(A ? "p1a" : "p2a", A ? (match.player1b ? `${last(match.player1a)} / ${last(match.player1b)}` : match.player1a) : (match.player2b ? `${last(match.player2a)} / ${last(match.player2b)}` : match.player2a), A ? hcpA : hcpB, color)
            : <>
              {input(A ? "p1a" : "p2a", A ? match.player1a : match.player2a, A ? hcpA : hcpB, color)}
              {!oneScorePerSide && input(A ? "p1b" : "p2b", A ? match.player1b : match.player2b, A ? hcp1b : hcp2b, color)}
            </>}
        </div>
      </div>
    );
  };

  return (
    <div className="fw-entry" style={{ position: "fixed", inset: 0, top: "env(safe-area-inset-top)", bottom: "env(safe-area-inset-bottom)", maxWidth: 720, margin: "0 auto", background: BG, zIndex: 200, display: "flex", flexDirection: "column" }}>
      <HoleToast items={toast} onDone={() => setToast(null)} />
      {showHcp && (
        <HcpModal match={match} isSingles={isSingles} teamAColor={teamAColor} teamBColor={teamBColor}
          onSave={v => { onSave({ ...match, ...v }); setShowHcp(false); }} onClose={() => setShowHcp(false)} />
      )}
      {showEndEarly && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div role="dialog" aria-label="End match early" style={{ background: CARD, borderRadius:2, padding: 20, maxWidth: 340, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 8 }}>End match early?</div>
            <div style={{ fontSize: 14, color: TEXT, marginBottom: 4 }}>
              {cur.state === "pending" ? "The match is tied, so it will be halved." :
               cur.leader ? `${cur.leader === "A" ? nameA : nameB} lead ${cur.up} up after ${cur.holesPlayed} holes.` :
               `Tied after ${cur.holesPlayed} holes, so it will be halved.`}
            </div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 16 }}>The holes left are recorded as halved.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setShowEndEarly(false)} style={{ flex: 1, minHeight: 44, background: "none", border: "1px solid var(--divider)", borderRadius:2, color: TEXT, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => {
                const ns = [...match.scores];
                for (const i of playHoles) { if (ns[i] === null || ns[i] === undefined) ns[i] = "H"; }
                onSave({ ...match, scores: ns });
                setShowEndEarly(false); onClose();
              }} style={{ flex: 1, minHeight: 44, background:"var(--danger-fill)", border: "none", borderRadius:2, color: "var(--on-danger)", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>End match</button>
            </div>
          </div>
        </div>
      )}
      {/* Title, with back and the rarely-used actions. */}
      <div style={{ display: "flex", alignItems: "center", height: 48, padding: "0 4px", flexShrink: 0 }}>
        <button onClick={onClose} aria-label="Back" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: TEXT, fontSize: 26, cursor: "pointer" }}>‹</button>
        <div className="serif" style={{ flex: 1, textAlign: "center", fontSize: 19, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{isScramble ? "Scramble" : isSingles ? "Singles" : "Best Ball"}{match.teeTime ? ` · ${match.teeTime.replace(/\s*[ap]\.?m\.?$/i, "")}` : ""}</div>
        <OverflowMenu items={[
          { label: "Edit handicaps", onSelect: () => setShowHcp(true) },
          posInRotation > 0 && { label: `Undo hole ${prevHole + 1}`, onSelect: handleUndo, confirm: { title: `Undo hole ${prevHole + 1}?`, body: "Its scores are cleared and you go back to that hole.", cta: "Undo" } },
          match.scores[hole] != null && { label: disputed ? `Remove the flag on hole ${hole + 1}` : `Flag hole ${hole + 1} as disputed`, onSelect: () => { const d = match.disputes || []; onSave({ ...match, disputes: disputed ? d.filter(h => h !== hole) : [...d, hole] }); } },
          !isComplete && { label: "End match early", danger: true, onSelect: () => setShowEndEarly(true) },
        ]} />
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "0 12px 8px" }}>
        {/* Team strip: both teams in their colors, the match status between. */}
        <div style={{ display: "flex", overflow: "hidden", background: CARD, minHeight: 52, marginBottom: 8 }}>
          {[["A", teamAColor, nameA, [match.player1a, match.player1b]], null, ["B", teamBColor, nameB, [match.player2a, match.player2b]]].map((t, i) => t ? (
            <div key={i} style={{ flex: 1, minWidth: 0, background: t[1], boxShadow: teamOutline(t[1]), color: contrastText(t[1]), padding: "6px 12px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: t[0] === "B" ? "flex-end" : "flex-start", textAlign: t[0] === "B" ? "right" : "left" }}>
              <span style={{ fontSize: 15, fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t[2]}</span>
              <span style={{ fontSize: 12, opacity: 0.9, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t[3].filter(Boolean).map(last).join(" & ")}</span>
            </div>
          ) : (
            <div key={i} style={{ width: 84, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1 }}>
              <span style={{ fontSize: 21, fontWeight:700, color: TEXT, whiteSpace: "nowrap" }}>{isComplete ? (cur.state === "halved" ? "Halved" : (cur.sublabel || "").replace(/\bUP\b/, "up")) : runLeader ? `${runAbs} up` : posInRotation ? "Tied" : "–"}</span>
              <span style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{isComplete ? "Final" : posInRotation ? `Thru ${posInRotation}` : "Not started"}</span>
            </div>
          ))}
        </div>

        {/* Holes: two rows of nine, colored by who won each; ring on this one. */}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(9, playHoles.length)}, 1fr)`, gap: 4, padding: "4px 4px 0", marginBottom: 8 }}>
          {playHoles.map(i => {
            const r = match.scores[i];
            const fill = r === "A" ? teamAColor : r === "B" ? teamBColor : r === "H" ? "var(--halved)" : "transparent";
            const isAct = i === hole;
            const flag = (match.disputes || []).includes(i);
            return (
              <button key={i} onClick={() => setHole(i)} aria-label={`Hole ${i + 1}`} aria-current={isAct ? "true" : undefined}
                style={{ position: "relative", height: 34, padding: 0, borderRadius: 2, cursor: "pointer", fontSize: 14, fontWeight: 500,
                  background: fill, color: r === "A" || r === "B" ? contrastText(fill) : TEXT,
                  border: "none", boxShadow: [r == null ? "inset 0 0 0 1px var(--divider)" : r === "A" || r === "B" ? teamOutline(fill, theme) : null, isAct ? "inset 0 0 0 2px var(--text)" : null].filter(x => x && x !== "none").join(", ") || "none" }}>
                {i + 1}{flag && <span aria-label="disputed" style={{ position: "absolute", top: 2, right: 2, color: "var(--warn)", display: "flex" }}><Icon name="flag" size={10} strokeWidth={2.5} /></span>}
              </button>
            );
          })}
        </div>

        {/* This hole. */}
        <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", padding: "4px 8px", marginBottom: 8, borderTop: "1px solid var(--divider)", borderBottom: "1px solid var(--divider)" }}>
          {[["Hole", hole + 1], ["Par", holePar], ["Index", holeHcp], ["Yards", holeYardage || "–"]].map(([k, v]) => (
            <div key={k} style={{ textAlign: "center", minWidth: 56 }}>
              <div style={{ fontSize: 12, color: MUTED }}>{k}</div>
              <div style={{ fontSize: 20, fontWeight: 500, color: TEXT, lineHeight: 1.15 }}>{v}</div>
            </div>
          ))}
        </div>

        {isComplete && (
          <div style={{ marginBottom: 8, background: CARD, borderRadius:2, padding: "8px 12px", fontSize: 14, color: TEXT }}>
            <b>{sentenceLabel(cur.longLabel)}</b>{cur.sublabel ? ` · ${sentenceLabel(cur.sublabel)}` : ""} <span style={{ color: MUTED }}>· you can still add scores</span>
          </div>
        )}
        {cur.state === "gap" && (
          <div style={{ marginBottom: 8, background: "color-mix(in srgb, var(--warn) 14%, var(--card))", borderRadius:2, padding: "6px 6px 6px 12px", display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ flex: 1, fontSize: 14, fontWeight: 600, color: "var(--warn)" }}>{cur.sublabel}</div>
            <button onClick={() => setHole(nextNeededHole)} style={{ minHeight: 40, padding: "0 12px", background: "none", border: "1px solid var(--warn)", borderRadius:2, color: "var(--warn)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Go to hole {nextNeededHole + 1}</button>
          </div>
        )}
      {cur.state === "extra" && (() => {
        const extraNum = (match.extra?.length || 0) + 1;
        const pPar = course.par[0];
        // Playoff holes are played from hole 1, with strokes as over a full 18.
        const netA = netScore(extraGross.a, strokesOnHole(hcpA, 0, course));
        const netB = netScore(extraGross.b, strokesOnHole(hcpB, 0, course));
        const pw = netA < netB ? "A" : netB < netA ? "B" : "H";
        const pwColor = pw === "A" ? teamAColor : pw === "B" ? teamBColor : "var(--accent)";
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
          <div style={{ marginBottom: 8, background: CARD, borderRadius:2, padding: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 2 }}>Playoff · hole {extraNum}</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 10 }}>Tied through {totalHoles}: sudden death, replaying hole 1 (par {pPar})</div>
            <div style={{ display: "flex", gap: 12, marginBottom: 10 }}>
              <ScoreInput label={match.player1a} hcp={hcpA} value={extraGross.a} onChange={v => setExtraGross(x => ({ ...x, a: v }))} color={teamAColor} par={pPar} />
              <ScoreInput label={match.player2a} hcp={hcpB} value={extraGross.b} onChange={v => setExtraGross(x => ({ ...x, b: v }))} color={teamBColor} par={pPar} />
            </div>
            <button onClick={confirmExtra} style={{ width: "100%", minHeight: 52, background: "var(--primary)", border: "none", borderRadius:2, color: "var(--on-primary)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Confirm playoff hole {extraNum}</button>
            {match.extra?.length > 0 && (
              <button onClick={undoExtra} style={{ width: "100%", marginTop: 8, minHeight: 44, background: "none", border: "1px solid var(--divider)", borderRadius:2, color: MUTED, fontSize: 14, cursor: "pointer" }}>Undo playoff hole {extraNum - 1}</button>
            )}
          </div>
        );
      })()}
        {cur.state !== "extra" && <>{teamCard("A")}{teamCard("B")}</>}
      </div>

      {/* The hole result and Confirm, always on screen. */}
      {cur.state !== "extra" && (
        <div style={{ flexShrink: 0, padding: "4px 12px 12px", background: BG }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: noneTouched ? MUTED : TEXT, textAlign: "center", margin: "0 0 8px", minHeight: 18 }}>{noneTouched ? "No scores yet" : hwLabel}</div>
          {cur.state === "gap" && hole !== nextNeededHole
            ? <button onClick={() => setHole(nextNeededHole)} style={{ width: "100%", minHeight: 52, background: "none", border: "1px solid var(--warn)", borderRadius:2, color: "var(--warn)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Enter hole {nextNeededHole + 1} first</button>
            : <button onClick={handleConfirm} style={{ width: "100%", minHeight: 52, background: "var(--primary)", border: "none", borderRadius:2, color: "var(--on-primary)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>{allPars() ? `Confirm all pars · hole ${hole + 1}` : `Confirm hole ${hole + 1}`}</button>}
        </div>
      )}
    </div>
  );
}
