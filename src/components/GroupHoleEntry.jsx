import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { netScore, strokesOnHole, computeMatchStatus, GOLD } from "../utils/scoring";
import { contrastText } from "../utils/color";
import ScoreInput from "./ScoreInput";
import OverflowMenu from "./OverflowMenu";
import { confirmTap } from "../utils/haptics";
import HoleToast from "./HoleToast";
import { holeSummary } from "../utils/holeSummary";

export default function GroupHoleEntry({ matches: rawMatches, course, cups, onSave, onClose, onHoleConfirmed }) {
  // The group plays one set of holes, so both matches count from the first
  // match's start hole even if the two were set up with different ones.
  const matches = rawMatches.map(m => ({ ...m, startHole: rawMatches[0].startHole || 0 }));
  const save = (mi, upd) => onSave(mi, { ...upd, startHole: rawMatches[mi].startHole || 0 });
  const { BG, CARD, CARD2, BORDER, MUTED } = useTheme();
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
  const sc0 = grossScores[0][hole], sc1 = grossScores[1][hole];

  const hw0 = holeWinner(0), hw1 = holeWinner(1);
  const hwColorOf = (mi, hw) => hw === "A" ? sideOf(mi).teamAColor : hw === "B" ? sideOf(mi).teamBColor : GOLD;
  const hw0Color = hwColorOf(0, hw0);
  const hw1Color = hwColorOf(1, hw1);

  const net0_1a = netScore(sc0.p1a, strOf(m0, rel(m0, "a")));
  const net0_2a = netScore(sc0.p2a, strOf(m0, rel(m0, "b")));
  const net1_1a = netScore(sc1.p1a, strOf(m1, rel(m1, "a")));
  const net1_2a = netScore(sc1.p2a, strOf(m1, rel(m1, "b")));

  const strokeEntries = [
    { name: m0.player1a, hcp: rel(m0, "a"), m: m0 }, { name: m0.player2a, hcp: rel(m0, "b"), m: m0 },
    { name: m1.player1a, hcp: rel(m1, "a"), m: m1 }, { name: m1.player2a, hcp: rel(m1, "b"), m: m1 },
  ].map(({ m, ...p }) => ({ ...p, strokes: strOf(m, p.hcp) })).filter(e => e.strokes > 0);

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

  const MatchBar = ({ m, lead, s, mi }) => {
    const { teamAColor, teamAColorDisp, teamAShort, teamBColor, teamBColorDisp, teamBShort } = sideOf(mi);
    const rAbs = Math.abs(lead), rLeader = lead > 0 ? "A" : lead < 0 ? "B" : null;
    return (
      <div style={{ display: "flex", alignItems: "stretch", borderRadius: 8, overflow: "hidden", border: `1px solid ${BORDER}`, marginBottom: 6 }}>
        <div style={{ flex: 1, background: rLeader === "A" ? teamAColor : "var(--panel-f)", padding: "5px 8px", minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: rLeader === "A" ? contrastText(teamAColor) : teamAColorDisp, letterSpacing: 1, fontFamily: "var(--mono)" }}>{teamAShort}</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: rLeader === "A" ? contrastText(teamAColor) : "var(--text-b)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.player1a}</div>
        </div>
        <div style={{ background: rLeader === "A" ? teamAColor : rLeader === "B" ? teamBColor : "#1a2a44", minWidth: 58, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "3px", borderLeft: `1px solid ${BORDER}`, borderRight: `1px solid ${BORDER}`, flexShrink: 0 }}>
          {s.state === "pending" ? <div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--mono)" }}>—</div>
          : s.state === "complete" || s.state === "halved" ? <><div style={{ fontSize: 12, color: "#FFD700", fontFamily: "var(--mono)", fontWeight: 800 }}>FINAL</div><div style={{ fontSize: 12, fontWeight: 900, color: rLeader ? contrastText(rLeader === "A" ? teamAColor : teamBColor) : "#fff", fontFamily: "var(--mono)" }}>{s.sublabel || "HALVED"}</div></>
          : <><div style={{ fontSize: 13, fontWeight: 900, color: rLeader ? contrastText(rLeader === "A" ? teamAColor : teamBColor) : "#fff", fontFamily: "var(--mono)", lineHeight: 1 }}>{rLeader ? rAbs : "AS"}</div><div style={{ fontSize: 12, color: rLeader ? `${contrastText(rLeader === "A" ? teamAColor : teamBColor)}aa` : "#88aacc", fontFamily: "var(--mono)" }}>{rLeader ? "UP" : "ALL SQ"}</div><div style={{ fontSize: 12, color: rLeader ? `${contrastText(rLeader === "A" ? teamAColor : teamBColor)}88` : "var(--muted)", fontFamily: "var(--mono)" }}>THRU {groupPosInRotation}</div></>}
        </div>
        <div style={{ flex: 1, background: rLeader === "B" ? teamBColor : "var(--panel-f)", padding: "5px 8px", display: "flex", flexDirection: "column", alignItems: "flex-end", minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: rLeader === "B" ? contrastText(teamBColor) : teamBColorDisp, letterSpacing: 1, fontFamily: "var(--mono)" }}>{teamBShort}</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: rLeader === "B" ? contrastText(teamBColor) : "var(--text-b)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "right", width: "100%" }}>{m.player2a}</div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ position: "fixed", inset: 0, top: "env(safe-area-inset-top)", bottom: "env(safe-area-inset-bottom)", maxWidth: 900, margin: "0 auto", background: BG, zIndex: 200, display: "flex", flexDirection: "column", overflowY: "auto" }}>
      <HoleToast items={toast} onDone={() => setToast(null)} />
      {showEndEarly && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 24, maxWidth: 320, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: "var(--gold-text)", marginBottom: 6, fontFamily: "var(--mono)" }}>END BOTH MATCHES EARLY?</div>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 20 }}>Remaining holes will be halved for both matches.</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setShowEndEarly(false)} style={{ flex: 1, padding: "10px", background: "none", border: `1px solid ${BORDER}`, borderRadius: 10, color: MUTED, fontSize: 12, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => {
                matches.forEach((m, mi) => { const ns = [...m.scores]; for (const i of groupPlayHoles) { if (ns[i] === null || ns[i] === undefined) ns[i] = "H"; } save(mi, { ...m, scores: ns }); });
                setShowEndEarly(false); onClose();
              }} style={{ flex: 1, padding: "10px", background: `linear-gradient(135deg,${teamBColor},${teamBColorDisp}66)`, border: `1px solid ${teamBColor}`, borderRadius: 10, color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ background: CARD, borderBottom: `1px solid ${BORDER}`, padding: "10px 12px", position: "sticky", top: 0, zIndex: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <button onClick={onClose} style={{ background: "none", border: `1px solid ${BORDER}`, borderRadius: 8, color: "var(--muted2)", padding: "0 14px", minHeight: 44, cursor: "pointer", fontSize: 13 }}>← Back</button>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}><div style={{ fontSize: 12, color: "var(--gold-text)", fontFamily: "var(--mono)", letterSpacing: 1 }}>GROUP · {m0.teeTime}</div>
          <OverflowMenu items={[
            groupPosInRotation > 0 && { label: `↩ Undo hole ${((hole - 1 + 18) % 18) + 1}`, onSelect: handleUndo, confirm: { title: `UNDO HOLE ${((hole - 1 + 18) % 18) + 1}?`, body: "Its scores are cleared and you go back to that hole.", cta: "Undo" } },
            !isComplete && { label: "End both matches early", danger: true, onSelect: () => setShowEndEarly(true) },
          ]} /></div>
        </div>
        <MatchBar m={m0} lead={runLead0} s={statuses[0]} mi={0} />
        <MatchBar m={m1} lead={runLead1} s={statuses[1]} mi={1} />
      </div>

      <div style={{ padding: "8px 10px 14px", display: "flex", gap: 2 }}>
        {groupPlayHoles.map((i) => {
          const s = m0.scores[i];
          const bg = s === "A" ? sideOf(0).teamAColor : s === "B" ? sideOf(0).teamBColor : s === "H" ? "var(--faint)" : CARD2;
          const isAct = i === hole;
          return <div key={i} onClick={() => setHole(i)} style={{ flex: 1, height: isAct ? 26 : 20, background: bg, borderRadius: 3, cursor: "pointer", border: isAct ? `2px solid ${GOLD}` : "2px solid transparent", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isAct ? 12 : 12, color: s === "A" || s === "B" ? contrastText(bg) : isAct ? "var(--strong)" : "var(--strong-dim)", fontFamily: "var(--mono)", fontWeight: 700 }}>{i + 1}</div>;
        })}
      </div>

      <div style={{ flex: 1, padding: "0 12px 0" }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 10, marginBottom: 12, padding: "10px", background: CARD, borderRadius: 12, border: `1px solid ${BORDER}` }}>
          <div style={{ textAlign: "center" }}><div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--mono)", letterSpacing:1 }}>HOLE</div><div style={{ fontSize: 28, fontWeight: 900, color: "var(--gold-text)", fontFamily: "var(--mono)", lineHeight: 1 }}>{hole + 1}</div></div>
          <div style={{ width: 1, background: BORDER }} />
          <div style={{ textAlign: "center" }}><div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--mono)", letterSpacing:1 }}>PAR</div><div style={{ fontSize: 28, fontWeight: 900, color: "var(--text)", fontFamily: "var(--mono)", lineHeight: 1 }}>{holePar}</div></div>
          <div style={{ width: 1, background: BORDER }} />
          <div style={{ textAlign: "center" }}><div style={{ fontSize: 12, color: "var(--muted)", fontFamily: "var(--mono)", letterSpacing:1 }}>HCP IDX</div><div style={{ fontSize: 28, fontWeight: 900, color: "var(--text)", fontFamily: "var(--mono)", lineHeight: 1 }}>{holeHcp}</div></div>
          {strokeEntries.length > 0 && <><div style={{ width: 1, background: BORDER }} /><div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}><div style={{ fontSize: 12, color: "var(--gold-text)", fontFamily: "var(--mono)", letterSpacing: 1 }}>STROKE</div><div style={{ fontSize: 12, color: "var(--gold-text)", marginTop: 1 }}>{strokeEntries.map(e => `${e.name}${e.strokes > 1 ? ` ×${e.strokes}` : ""}`).join(", ")}</div></div></>}
        </div>

        {isComplete && (
          <div style={{ marginBottom: 10, background: `${GOLD}22`, border: `1px solid ${GOLD}55`, borderRadius: 12, padding: "12px 16px", textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: "var(--gold-text)" }}>BOTH MATCHES COMPLETE 🏆</div>
          </div>
        )}
        {hasGap && (
          <div style={{ marginBottom: 8, background: "#e67e2222", border: "1px solid #e67e2299", borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: 18 }}>⚠</div>
            <div style={{ fontSize: 12, color: "#e67e22", fontFamily: "var(--mono)" }}>
              {statuses.map((st, mi) => st.state === "gap" && <div key={mi}>{matches[mi].player1a} v {matches[mi].player2a}: {st.sublabel}</div>)}
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          {[
            { m: m0, sc: sc0, mi: 0, hwColor: hw0Color, hw: hw0, netA: net0_1a, netB: net0_2a },
            { m: m1, sc: sc1, mi: 1, hwColor: hw1Color, hw: hw1, netA: net1_1a, netB: net1_2a },
          ].map(({ m, sc, mi, hwColor, hw, netA, netB }) => (
            <div key={mi} style={{ flex: 1, borderRadius: 14, overflow: "hidden", border: `1px solid ${BORDER}`, display: "flex", flexDirection: "column" }}>
              <div style={{ background: `${sideOf(mi).teamAColor}22`, padding: "10px 6px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 120 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: sideOf(mi).teamAColorDisp, letterSpacing: 1, fontFamily: "var(--mono)", marginBottom: 4 }}>{sideOf(mi).teamAShort}</div>
                <ScoreInput label={m.player1a} hcp={rel(m, "a")} value={sc.p1a} onChange={v => { touch(mi, "p1a"); setSc(mi, s => ({ ...s, p1a: v })); }} untouched={untouched(mi, "p1a")} color={sideOf(mi).teamAColorDisp} labelColor={strOf(m, rel(m, "a")) > 0 ? GOLD : null} strokes={strOf(m, rel(m, "a")) || 1} par={holePar} />
              </div>
              <div style={{ background: CARD2, padding: "5px 0", textAlign: "center", fontSize: 12, fontWeight: 900, color: MUTED, fontFamily: "var(--mono)", letterSpacing:1, borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }}>VS</div>
              <div style={{ background: `${sideOf(mi).teamBColor}33`, padding: "10px 6px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 120 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: sideOf(mi).teamBColorDisp, letterSpacing: 1, fontFamily: "var(--mono)", marginBottom: 4 }}>{sideOf(mi).teamBShort}</div>
                <ScoreInput label={m.player2a} hcp={rel(m, "b")} value={sc.p2a} onChange={v => { touch(mi, "p2a"); setSc(mi, s => ({ ...s, p2a: v })); }} untouched={untouched(mi, "p2a")} color={sideOf(mi).teamBColorDisp} labelColor={strOf(m, rel(m, "b")) > 0 ? GOLD : null} strokes={strOf(m, rel(m, "b")) || 1} par={holePar} />
              </div>
              <div style={{ background: hwColor, padding: "8px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 900, color: "#fff", fontFamily: "var(--mono)", letterSpacing: 1 }}>
                  {hw === "A" ? `${m.player1a} wins` : hw === "B" ? `${m.player2a} wins` : "HALVED"}
                </div>
                <div style={{ fontSize: 12, color: "#ffffffbb", marginTop: 1, fontFamily: "var(--mono)" }}>
                  {hw === "H" ? `net ${netA} · ${netB}` : `net ${netA} vs ${netB}`}
                </div>
              </div>
            </div>
          ))}
        </div>

        {[0, 1].some(mi => untouched(mi, "p1a") || untouched(mi, "p2a")) && (
          <div style={{ fontSize: 12, color: "var(--muted)", textAlign: "center", margin: "0 0 4px" }}>Faded scores are still the par default. Tap − or + to set them.</div>
        )}
        {/* Pinned to the bottom of the screen until scrolled to (see HoleEntry).
            Stays after both matches are decided, so the group can keep entering
            gross scores for the holes it plays out. */}
        {(
          <div style={{ position: "sticky", bottom: 0, zIndex: 5, padding: "12px 4px 4px", margin: "0 -4px", background: `linear-gradient(to bottom, transparent, ${BG} 18px)` }}>
          <button onClick={handleConfirm} style={{ width: "100%", padding: "15px", background: `linear-gradient(135deg,${GOLD},${GOLD}aa)`, border: "none", borderRadius: 14, color: "var(--on-gold)", fontWeight: 900, fontSize: 15, cursor: "pointer", letterSpacing: 1, fontFamily: "var(--mono)", boxShadow: `0 4px 18px ${GOLD}44`, marginBottom: 8 }}>{[0, 1].every(mi => untouched(mi, "p1a") && untouched(mi, "p2a")) ? `CONFIRM ALL PARS · HOLE ${hole + 1} →` : `CONFIRM HOLE ${hole + 1} →`}</button>
          </div>
        )}
      </div>
    </div>
  );
}
