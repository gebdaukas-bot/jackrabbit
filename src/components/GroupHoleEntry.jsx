import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { netScore, strokesOnHole, computeMatchStatus, GOLD } from "../utils/scoring";
import ScorePad, { useSwipe } from "./ScorePad";
import OverflowMenu from "./OverflowMenu";
import { confirmTap } from "../utils/haptics";
import HoleToast from "./HoleToast";
import { holeSummary } from "../utils/holeSummary";

export default function GroupHoleEntry({ matches: rawMatches, course, cups, onSave, onClose, onHoleConfirmed }) {
  // The group plays one set of holes, so both matches count from the first
  // match's start hole even if the two were set up with different ones.
  const matches = rawMatches.map(m => ({ ...m, startHole: rawMatches[0].startHole || 0 }));
  const save = (mi, upd) => onSave(mi, { ...upd, startHole: rawMatches[mi].startHole || 0 });
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED } = useTheme();
  const d = null; // trial styles removed
  // A trial style (design/tokens.js), when one is picked.
  const Z = d?.size, HD = d ? d.c.header : CARD, HI = d ? d.c.headerInk : TEXT, HM = d ? `${d.c.headerInk}b3` : MUTED;
  // One color/name bundle per match in the group — companion matches in a cup
  // with more than two teams can be different pairings, so each half of the
  // screen is painted in its own match's two team colors.
  const sideOf = mi => cups[mi] || cups[0];
  // Chrome shared by the whole group (the End Early confirm button) uses the
  // first match's pairing.
  const { teamBColor, teamBColorDisp } = sideOf(0);

  const initHole = () => {
    const hp = matches.map(m => {
      const startHole = m.startHole || 0;
      const totalHoles = m.totalHoles || 18;
      const s = computeMatchStatus(m.scores, "A", "B", startHole, totalHoles);
      return s.holesPlayed < totalHoles ? (startHole + s.holesPlayed) % 18 : (startHole + totalHoles - 1) % 18;
    });
    return Math.max(...hp);
  };
  const [hole, setHole] = useState(initHole);
  const [showEndEarly, setShowEndEarly] = useState(false);

  const [grossScores, setGrossScores] = useState(() =>
    matches.map(m =>
      Array.from({ length: 18 }, (_, i) => {
        const par = course.par[i];
        return {
          p1a: Array.isArray(m.grossP1a) && m.grossP1a[i] != null ? m.grossP1a[i] : par,
          p2a: Array.isArray(m.grossP2a) && m.grossP2a[i] != null ? m.grossP2a[i] : par,
        };
      })
    )
  );

  // Scores someone has actually set on this hole; the rest are the par default
  // and show faded (see HoleEntry).
  const [touched, setTouched] = useState(() => new Set());
  useEffect(() => { setTouched(new Set()); }, [hole]);
  const GROSS = { p1a: "grossP1a", p2a: "grossP2a" };
  const untouched = (mi, k) => !touched.has(`${mi}${k}`) && !(Array.isArray(matches[mi][GROSS[k]]) && matches[mi][GROSS[k]][hole] != null);
  const touch = (mi, k) => setTouched(t => (t.has(`${mi}${k}`) ? t : new Set(t).add(`${mi}${k}`)));
  const [toast, setToast] = useState(null);

  const holeHcp = course.hcp[hole], holePar = course.par[hole];
  // Strokes on this hole, allocated over the holes the match actually plays.
  // Each singles match plays off its low man: whatever the match stores, the
  // lower of the two plays off zero and the other gets the difference.
  const rel = (m, side) => {
    const a = Math.round(Number(m.hcp1a) || 0), b = Math.round(Number(m.hcp2a) || 0);
    return (side === "a" ? a : b) - Math.min(a, b);
  };
  const strOf = (m, hcp) => strokesOnHole(hcp || 0, hole, course, m.startHole || 0, m.totalHoles || 18);

  const holeWinner = (mi) => {
    const sc = grossScores[mi][hole];
    const m = matches[mi];
    const net1a = netScore(sc.p1a, strOf(m, rel(m, "a")));
    const net2a = netScore(sc.p2a, strOf(m, rel(m, "b")));
    return net1a < net2a ? "A" : net2a < net1a ? "B" : "H";
  };

  const setSc = (mi, updater) => {
    setGrossScores(prev => {
      const next = prev.map(ms => [...ms]);
      next[mi][hole] = typeof updater === "function" ? updater(prev[mi][hole]) : updater;
      return next;
    });
  };

  const handleConfirm = () => {
    confirmTap();
    // Lets the cup ask about a longest-drive / closest-to-the-pin hole once it's scored.
    const confirmedHole = hole;
    setTimeout(() => onHoleConfirmed?.(confirmedHole), 0);
    const notes = [];
    matches.forEach((m, mi) => {
      const hw = holeWinner(mi);
      const ns = [...m.scores]; ns[hole] = hw;
      const toArr = (existing, newVal) => {
        const arr = Array.isArray(existing) ? [...existing] : Array(18).fill(null);
        arr[hole] = newVal;
        return arr;
      };
      save(mi, { ...m, scores: ns, grossP1a: toArr(m.grossP1a, grossScores[mi][hole].p1a), grossP2a: toArr(m.grossP2a, grossScores[mi][hole].p2a) });
      notes.push({ ...holeSummary(m, ns, hole, m.startHole || 0, m.totalHoles || 18), color: hwColorOf(mi, hw) });
    });
    setToast(notes);
    const startHole = matches[0].startHole || 0;
    const totalHoles = matches[0].totalHoles || 18;
    const posInRotation = (hole - startHole + 18) % 18;
    if (posInRotation < totalHoles - 1) {
      const nextHole = (hole + 1) % 18;
      const nextPar = course.par[nextHole];
      setHole(nextHole);
      setGrossScores(prev => {
        const next = prev.map(ms => [...ms]);
        next[0][nextHole] = { p1a: nextPar, p2a: nextPar };
        next[1][nextHole] = { p1a: nextPar, p2a: nextPar };
        return next;
      });
    }
  };

  const handleUndo = () => {
    const startHole = matches[0].startHole || 0;
    const posInRotation = (hole - startHole + 18) % 18;
    if (posInRotation === 0) return;
    const undoHole = (hole - 1 + 18) % 18;
    matches.forEach((m, mi) => {
      const ns = [...m.scores]; ns[undoHole] = null;
      const clearArr = arr => { const a = Array.isArray(arr) ? [...arr] : Array(18).fill(null); a[undoHole] = null; return a; };
      save(mi, { ...m, scores: ns, grossP1a: clearArr(m.grossP1a), grossP2a: clearArr(m.grossP2a) });
    });
    setHole(undoHole);
    const prevPar = course.par[undoHole];
    setGrossScores(prev => {
      const next = prev.map(ms => [...ms]);
      next[0][undoHole] = { p1a: prevPar, p2a: prevPar };
      next[1][undoHole] = { p1a: prevPar, p2a: prevPar };
      return next;
    });
  };

  const statuses = matches.map((m, mi) => computeMatchStatus(m.scores, sideOf(mi).teamAShort, sideOf(mi).teamBShort, m.startHole || 0, m.totalHoles || 18));
  const isComplete = statuses.every(s => s.state === "complete" || s.state === "halved");
  const hasGap = statuses.some(s => s.state === "gap");

  const m0 = matches[0], m1 = matches[1];

  const hw0 = holeWinner(0), hw1 = holeWinner(1);
  const hwColorOf = (mi, hw) => hw === "A" ? sideOf(mi).teamAColor : hw === "B" ? sideOf(mi).teamBColor : GOLD;

  const groupStartHole = matches[0].startHole || 0;
  const groupTotalHoles = matches[0].totalHoles || 18;
  const groupPlayHoles = Array.from({ length: groupTotalHoles }, (_, k) => (groupStartHole + k) % 18);
  const groupPosInRotation = (hole - groupStartHole + 18) % 18;
  let runLead0 = 0, runLead1 = 0;
  for (let k = 0; k < groupPosInRotation; k++) {
    const i = (groupStartHole + k) % 18;
    if (m0.scores[i] === "A") runLead0++; else if (m0.scores[i] === "B") runLead0--;
    if (m1.scores[i] === "A") runLead1++; else if (m1.scores[i] === "B") runLead1--;
  }

  // Holes in play order; you can move to any hole already scored and the next one.
  const posOf = h => (h - groupStartHole + 18) % 18;
  const reach = Math.min(groupTotalHoles - 1, Math.max(...matches.map((m, mi) => statuses[mi].holesPlayed),
    ...groupPlayHoles.map((h, k) => (matches.some(m => m.scores[h] != null) ? k + 1 : 0))));
  const goPos = k => { if (k >= 0 && k <= reach) setHole(groupPlayHoles[k]); };
  const swipe = useSwipe(() => goPos(posOf(hole) + 1), () => goPos(posOf(hole) - 1));
  const gapAt = statuses.map((st, mi) => (st.state === "gap" ? (groupStartHole + st.holesPlayed) % 18 : null)).filter(h => h != null);
  const firstGap = gapAt.length ? groupPlayHoles.find(h => gapAt.includes(h)) : null;
  const leadText = (mi, lead, st) => {
    const sd = sideOf(mi);
    if (st.state === "complete" || st.state === "halved") return { t: `${st.longLabel}${st.sublabel ? ` · ${st.sublabel}` : ""}`, c: TEXT };
    if (!lead) return { t: groupPosInRotation ? `All square thru ${groupPosInRotation}` : "Not started", c: TEXT };
    return { t: `${lead > 0 ? matches[mi].player1a : matches[mi].player2a} ${Math.abs(lead)} up thru ${groupPosInRotation}`, c: lead > 0 ? sd.teamAColorDisp : sd.teamBColorDisp };
  };
  const pad = (mi, key) => {
    const m = matches[mi], sd = sideOf(mi), side = key === "p1a" ? "a" : "b";
    const st = strOf(m, rel(m, side));
    return (
      <ScorePad key={`${mi}${key}`} label={key === "p1a" ? m.player1a : m.player2a} par={holePar} value={grossScores[mi][hole][key]}
        strokes={rel(m, side)} fill={side === "a" ? sd.teamAColor : sd.teamBColor}
        color={side === "a" ? sd.teamAColorDisp : sd.teamBColorDisp} sub={st > 0 ? `★ ${st > 1 ? `${st} strokes` : "stroke"}` : null} accent={st > 0}
        untouched={untouched(mi, key)} onChange={v => { touch(mi, key); setSc(mi, x => ({ ...x, [key]: v })); }} />
    );
  };
  const holeLine = mi => {
    const hw = mi ? hw1 : hw0, m = matches[mi], sd = sideOf(mi);
    return hw === "A" ? { t: `${m.player1a} wins the hole`, c: sd.teamAColorDisp } : hw === "B" ? { t: `${m.player2a} wins the hole`, c: sd.teamBColorDisp } : { t: "Hole halved", c: "var(--gold-text)" };
  };
  const allPars = [0, 1].every(mi => untouched(mi, "p1a") && untouched(mi, "p2a"));

  return (
    <div style={{ position: "fixed", inset: 0, top: "env(safe-area-inset-top)", bottom: "env(safe-area-inset-bottom)", maxWidth: 900, margin: "0 auto", background: BG, zIndex: 200, display: "flex", flexDirection: "column", fontFamily: d?.text, fontVariantNumeric: "tabular-nums" }}>
      <HoleToast items={toast} onDone={() => setToast(null)} />
      {showEndEarly && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 24, maxWidth: 320, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: "var(--gold-text)", marginBottom: 6 }}>End both matches early?</div>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 20 }}>Remaining holes will be halved for both matches.</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setShowEndEarly(false)} style={{ flex: 1, padding: "10px", background: "none", border: `1px solid ${BORDER}`, borderRadius: 10, color: MUTED, fontSize: 12, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => {
                matches.forEach((m, mi) => { const ns = [...m.scores]; for (const i of groupPlayHoles) { if (ns[i] === null || ns[i] === undefined) ns[i] = "H"; } save(mi, { ...m, scores: ns }); });
                setShowEndEarly(false); onClose();
              }} style={{ flex: 1, padding: "10px", background: `linear-gradient(135deg,${teamBColor},${teamBColorDisp}66)`, border: `1px solid ${teamBColor}`, borderRadius: 10, color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Confirm</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ background: HD, color: HI, borderBottom: d && d.list !== "ruled" ? "none" : `1px solid ${BORDER}`, padding: "6px 8px 8px", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button onClick={onClose} aria-label="Back" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: "var(--muted2)", fontSize: 24, cursor: "pointer" }}>‹</button>
          <button onClick={() => goPos(posOf(hole) - 1)} disabled={posOf(hole) === 0} aria-label="Previous hole" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: posOf(hole) === 0 ? "var(--faint)" : TEXT, fontSize: 24, cursor: "pointer" }}>◀</button>
          <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
            <div style={{ fontSize: Z ? Z.l : 24, fontWeight: 800, fontFamily: d?.display, color: HI, lineHeight: 1.1, whiteSpace: "nowrap" }}>Hole {hole + 1}</div>
            <div style={{ fontSize: Z ? Z.s : 14, color: HM, whiteSpace: "nowrap" }}>Par {holePar} · SI {holeHcp}{m0.teeTime ? ` · group ${m0.teeTime}` : ""}</div>
          </div>
          <button onClick={() => goPos(posOf(hole) + 1)} disabled={posOf(hole) >= reach} aria-label="Next hole" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: posOf(hole) >= reach ? "var(--faint)" : TEXT, fontSize: 24, cursor: "pointer" }}>▶</button>
          <OverflowMenu items={[
            groupPosInRotation > 0 && { label: `↩ Undo hole ${((hole - 1 + 18) % 18) + 1}`, onSelect: handleUndo, confirm: { title: `UNDO HOLE ${((hole - 1 + 18) % 18) + 1}?`, body: "Its scores are cleared for both matches and you go back to that hole.", cta: "Undo" } },
            !isComplete && { label: "End both matches early", danger: true, onSelect: () => setShowEndEarly(true) },
          ]} />
        </div>
        {[0, 1].map(mi => { const l = leadText(mi, mi ? runLead1 : runLead0, statuses[mi]); return (
          <div key={mi} style={{ display: "flex", justifyContent: "space-between", gap: 8, margin: "2px 4px", fontSize: 14 }}>
            <span style={{ color: HM, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{matches[mi].player1a} v {matches[mi].player2a}</span>
            <span style={{ color: d ? HI : l.c, fontWeight: 700, whiteSpace: "nowrap" }}>{l.t}</span>
          </div>
        ); })}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${groupPlayHoles.length}, 1fr)`, gap: 2, marginTop: 6 }}>
          {groupPlayHoles.map((i, k) => {
            const done = matches.every(m => m.scores[i] != null), some = matches.some(m => m.scores[i] != null);
            return <button key={i} onClick={() => goPos(k)} aria-label={`Hole ${i + 1}`} disabled={k > reach}
              style={{ height: 22, padding: 0, border: i === hole ? `2px solid ${GOLD}` : "none", borderRadius: 4, background: done ? "var(--halved)" : some ? "var(--warn)" : CARD2, cursor: k > reach ? "default" : "pointer", opacity: k > reach ? 0.5 : 1 }} />;
          })}
        </div>
      </div>

      <div {...swipe} style={{ flex: 1, overflowY: "auto", padding: d ? "8px 16px" : "4px 14px 12px", touchAction: "pan-y" }}>
        {hasGap && (
          <div style={{ margin: "10px 0 2px", background: "color-mix(in srgb, var(--warn) 13%, transparent)", border: "1px solid color-mix(in srgb, var(--warn) 60%, transparent)", borderRadius: 12, padding: "8px 14px", fontSize: 14, fontWeight: 700, color: "var(--warn)" }}>
            {statuses.map((st, mi) => st.state === "gap" && <div key={mi}>⚠ {matches[mi].player1a} v {matches[mi].player2a}: {st.sublabel}</div>)}
          </div>
        )}
        {isComplete && <div style={{ margin: "10px 0 2px", fontSize: 14, fontWeight: 700, color: "var(--gold-text)" }}>🏆 Both matches are final · you can still add scores</div>}
        {[0, 1].map(mi => { const h = holeLine(mi); return (
          <div key={mi} style={{ marginTop: mi ? 6 : 0, paddingTop: mi ? 8 : 0, borderTop: mi ? `1px solid ${BORDER}` : "none" }}>
            {pad(mi, "p1a")}
            {pad(mi, "p2a")}
            <div style={{ fontSize: Z ? Z.s : 14, fontWeight: 700, color: d ? TEXT : h.c, textAlign: "right" }}>{h.t}</div>
          </div>
        ); })}
      </div>

      <div style={{ flexShrink: 0, padding: d ? "8px 16px 16px" : "8px 14px 12px", background: d ? BG : CARD, borderTop: d && d.list !== "ruled" ? "none" : `1px solid ${BORDER}` }}>
        {[0, 1].some(mi => untouched(mi, "p1a") || untouched(mi, "p2a")) && <div style={{ fontSize: 12, color: MUTED, textAlign: "center", marginBottom: 6 }}>Faded = par, not yet set</div>}
        {firstGap != null && hole !== firstGap
          ? <button onClick={() => setHole(firstGap)} style={{ width: "100%", boxSizing: "border-box", minHeight: 56, background: "color-mix(in srgb, var(--warn) 13%, transparent)", border: "1px solid color-mix(in srgb, var(--warn) 40%, transparent)", borderRadius: 12, color: "var(--warn)", fontWeight: 800, fontSize: 16, cursor: "pointer" }}>⚠ Enter hole {firstGap + 1} first</button>
          : <button onClick={handleConfirm} style={{ width: "100%", minHeight: 56, background: d ? d.c.gold : GOLD, border: "none", borderRadius: d ? d.radius : 14, color: d ? d.c.onGold : "var(--on-accent)", fontWeight: d ? 700 : 800, fontSize: Z ? Z.m : 16, cursor: "pointer", boxShadow: d ? "none" : `0 4px 18px color-mix(in srgb, var(--accent) 27%, transparent)` }}>{allPars ? `Confirm all pars · hole ${hole + 1}` : `Confirm hole ${hole + 1}`} →</button>}
      </div>
    </div>
  );
}
