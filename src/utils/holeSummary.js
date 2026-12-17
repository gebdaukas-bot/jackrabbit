// Plain-words feedback after a hole is confirmed: who took the hole, and where
// the match stands now ("Carter 2 up thru 7", "Brandt & Cruz win 3&2").
import { computeMatchStatus } from "./scoring.js";

const last = n => (n || "").trim().split(/\s+/).pop();

// A side by its players' last names: "Carter", or "Brandt & Cruz" for a pair.
export function sideLabel(m, side) {
  const [a, b] = side === "A" ? [m.player1a, m.player1b] : [m.player2a, m.player2b];
  return b ? `${last(a)} & ${last(b)}` : last(a) || (side === "A" ? "Side A" : "Side B");
}

const verb = (m, side) => ((side === "A" ? m.player1b : m.player2b) ? "win" : "wins");

export function holeSummary(m, scores, hole, startHole = 0, totalHoles = 18) {
  const hw = scores[hole];
  const A = sideLabel(m, "A"), B = sideLabel(m, "B");
  const title = hw === "A" ? `Hole ${hole + 1}: ${A} ${verb(m, "A")}`
    : hw === "B" ? `Hole ${hole + 1}: ${B} ${verb(m, "B")}`
    : `Hole ${hole + 1} halved`;
  const s = computeMatchStatus(scores, A, B, startHole, totalHoles);
  let detail;
  if (s.state === "complete") detail = `${s.leader === "A" ? A : B} ${verb(m, s.leader)} the match ${s.sublabel}`;
  else if (s.state === "halved") detail = "Match halved";
  else if (s.state === "gap") detail = s.sublabel;
  else detail = s.leader ? `${s.leader === "A" ? A : B} ${s.up} up thru ${s.holesPlayed}` : `All square thru ${s.holesPlayed}`;
  return { title, detail, winner: hw };
}
