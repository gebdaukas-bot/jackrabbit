import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { netScore, strokesOnHole, computeMatchStatus } from "../utils/scoring";
import { contrastText, teamOutline } from "../utils/color";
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
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, theme } = useTheme();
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
  const hwColorOf = (mi, hw) => hw === "A" ? sideOf(mi).teamAColor : hw === "B" ? sideOf(mi).teamBColor : "var(--halved)";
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

  const last = n => (n || "").trim().split(/\s+/).pop();
  const noneTouched = [0, 1].every(mi => untouched(mi, "p1a") && untouched(mi, "p2a"));
  const gapAt = statuses.map((st) => (st.state === "gap" ? (groupStartHole + st.holesPlayed) % 18 : null)).filter(h => h != null);
  const firstGap = gapAt.length ? groupPlayHoles.find(h => gapAt.includes(h)) : null;
  const statusOf = (mi, lead) => {
    const st = statuses[mi];
    if (st.state === "complete" || st.state === "halved") return { big: st.state === "halved" ? "Halved" : (st.sublabel || "").replace(/\bUP\b/, "up"), small: "Final" };
    if (!groupPosInRotation) return { big: "–", small: "Not started" };
    return { big: lead ? `${Math.abs(lead)} up` : "Tied", small: `Thru ${groupPosInRotation}`, who: lead > 0 ? "A" : lead < 0 ? "B" : null };
  };
  // One card per match: its status in the header, the two golfers side by side
  // in their team colors, and what this hole comes to.
  const matchCard = mi => {
    const m = matches[mi], sd = sideOf(mi), sc = grossScores[mi][hole], lead = mi ? runLead1 : runLead0;
    const st = statusOf(mi, lead), hw = mi ? hw1 : hw0;
    const leaderName = st.who === "A" ? last(m.player1a) : st.who === "B" ? last(m.player2a) : null;
    const input = (key, name, side) => {
      const h = rel(m, side);
      return <ScoreInput key={key} label={name} hcp={h} strokes={strOf(m, h)} value={sc[key]} par={holePar} color={side === "a" ? sd.teamAColor : sd.teamBColor}
        untouched={untouched(mi, key)} onChange={v => { touch(mi, key); setSc(mi, x => ({ ...x, [key]: v })); }} />;
    };
    const net = (key, side) => netScore(sc[key], strOf(m, rel(m, side)));
    const result = untouched(mi, "p1a") && untouched(mi, "p2a") ? "No scores yet"
      : hw === "A" ? `${last(m.player1a)} wins the hole · net ${net("p1a", "a")} v ${net("p2a", "b")}`
      : hw === "B" ? `${last(m.player2a)} wins the hole · net ${net("p2a", "b")} v ${net("p1a", "a")}`
      : `Halved · both net ${net("p1a", "a")}`;
    return (
      <div key={mi} style={{ border: "1px solid var(--divider)", borderRadius: 2, padding: "10px 12px 10px", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{last(m.player1a)} v {last(m.player2a)}</span>
          <span style={{ fontSize: 15, fontWeight:700, color: TEXT, whiteSpace: "nowrap" }}>{leaderName ? `${leaderName} ${st.big}` : st.big}</span>
          <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>{st.small}</span>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {input("p1a", m.player1a, "a")}
          {input("p2a", m.player2a, "b")}
        </div>
        <div style={{ fontSize: 13, color: result === "No scores yet" ? MUTED : TEXT, fontWeight: 600, textAlign: "center", marginTop: 8 }}>{result}</div>
      </div>
    );
  };

  return (
    <div className="fw-entry" style={{ position: "fixed", inset: 0, top: "env(safe-area-inset-top)", bottom: "env(safe-area-inset-bottom)", maxWidth: 720, margin: "0 auto", background: BG, zIndex: 200, display: "flex", flexDirection: "column" }}>
      <HoleToast items={toast} onDone={() => setToast(null)} />
      {showEndEarly && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div role="dialog" aria-label="End both matches early" style={{ background: CARD, borderRadius:2, padding: 20, maxWidth: 340, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 8 }}>End both matches early?</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 16 }}>The holes left are recorded as halved in both matches.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setShowEndEarly(false)} style={{ flex: 1, minHeight: 44, background: "none", border: "1px solid var(--divider)", borderRadius:2, color: TEXT, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => {
                matches.forEach((m, mi) => { const ns = [...m.scores]; for (const i of groupPlayHoles) { if (ns[i] === null || ns[i] === undefined) ns[i] = "H"; } save(mi, { ...m, scores: ns }); });
                setShowEndEarly(false); onClose();
              }} style={{ flex: 1, minHeight: 44, background:"var(--danger-fill)", border: "none", borderRadius:2, color: "var(--on-danger)", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>End matches</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", height: 48, padding: "0 4px", flexShrink: 0 }}>
        <button onClick={onClose} aria-label="Back" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: TEXT, fontSize: 26, cursor: "pointer" }}>‹</button>
        <div className="serif" style={{ flex: 1, textAlign: "center", fontSize: 19, color: TEXT, whiteSpace: "nowrap" }}>Singles group{m0.teeTime ? ` · ${m0.teeTime.replace(/\s*[ap]\.?m\.?$/i, "")}` : ""}</div>
        <OverflowMenu items={[
          groupPosInRotation > 0 && { label: `Undo hole ${((hole - 1 + 18) % 18) + 1}`, onSelect: handleUndo, confirm: { title: `Undo hole ${((hole - 1 + 18) % 18) + 1}?`, body: "Its scores are cleared in both matches and you go back to that hole.", cta: "Undo" } },
          !isComplete && { label: "End both matches early", danger: true, onSelect: () => setShowEndEarly(true) },
        ]} />
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "0 12px 8px" }}>
        {/* Holes: two rows of nine; a hole is shaded once both matches have it. */}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(9, groupPlayHoles.length)}, 1fr)`, gap: 4, padding: "4px 4px 0", marginBottom: 8 }}>
          {groupPlayHoles.map(i => {
            const done = matches.every(m => m.scores[i] != null), some = matches.some(m => m.scores[i] != null);
            const one = matches.length && matches[0].scores[i];
            const fill = done ? (one === "A" ? sideOf(0).teamAColor : one === "B" ? sideOf(0).teamBColor : "var(--halved)") : "transparent";
            const isAct = i === hole;
            return (
              <button key={i} onClick={() => setHole(i)} aria-label={`Hole ${i + 1}`} aria-current={isAct ? "true" : undefined}
                style={{ height: 34, padding: 0, borderRadius: 2, cursor: "pointer", fontSize: 14, fontWeight: 500, border: "none",
                  background: fill, color: done && (one === "A" || one === "B") ? contrastText(fill) : TEXT,
                  boxShadow: [!done ? (some ? "inset 0 0 0 2px var(--warn)" : "inset 0 0 0 1px var(--divider)") : (one === "A" || one === "B") ? teamOutline(fill, theme) : null, isAct ? "inset 0 0 0 2px var(--text)" : null].filter(x => x && x !== "none").join(", ") || "none" }}>{i + 1}</button>
            );
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 8px", marginBottom: 8, borderTop: "1px solid var(--divider)", borderBottom: "1px solid var(--divider)" }}>
          {[["Hole", hole + 1], ["Par", holePar], ["Index", holeHcp], ["Yards", course.yardage?.[hole] || "–"]].map(([k, v]) => (
            <div key={k} style={{ textAlign: "center", minWidth: 56 }}>
              <div style={{ fontSize: 12, color: MUTED }}>{k}</div>
              <div style={{ fontSize: 20, fontWeight: 500, color: TEXT, lineHeight: 1.15 }}>{v}</div>
            </div>
          ))}
        </div>
        {hasGap && (
          <div style={{ marginBottom: 8, background: "color-mix(in srgb, var(--warn) 14%, var(--card))", borderRadius:2, padding: "8px 12px", fontSize: 14, fontWeight: 600, color: "var(--warn)" }}>
            {statuses.map((st, mi) => st.state === "gap" && <div key={mi}>{last(matches[mi].player1a)} v {last(matches[mi].player2a)}: {st.sublabel}</div>)}
          </div>
        )}
        {isComplete && <div style={{ marginBottom: 8, background: CARD, borderRadius:2, padding: "8px 12px", fontSize: 14, color: TEXT }}><b>Both matches are final</b> <span style={{ color: MUTED }}>· you can still add scores</span></div>}
        {matchCard(0)}
        {matchCard(1)}
      </div>

      <div style={{ flexShrink: 0, padding: "4px 12px 12px", background: BG }}>
        {firstGap != null && hole !== firstGap
          ? <button onClick={() => setHole(firstGap)} style={{ width: "100%", minHeight: 52, background: "none", border: "1px solid var(--warn)", borderRadius:2, color: "var(--warn)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Enter hole {firstGap + 1} first</button>
          : <button onClick={handleConfirm} style={{ width: "100%", minHeight: 52, background: "var(--primary)", border: "none", borderRadius:2, color: "var(--on-primary)", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>{noneTouched ? `Confirm all pars · hole ${hole + 1}` : `Confirm hole ${hole + 1}`}</button>}
      </div>
    </div>
  );
}
