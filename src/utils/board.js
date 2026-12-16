// Small shared rules for the board, the Home screen and Scorecards, kept here so
// every screen agrees (and so they can be tested without React).
import { computeMatchStatus } from "./scoring.js";

// A match is live once it has started and isn't final, including one with a
// hole missing ("gap") or in a playoff ("extra"): it is still being played.
export const isLiveState = s => s.state === "live" || s.state === "gap" || s.state === "extra";

// How many of a cup's matches are live, from assembled days.
export function countLive(days) {
  let n = 0;
  for (const d of days || []) for (const m of d.matches || []) {
    const r = d.rounds?.[m.roundIdx ?? 0] || {};
    if (isLiveState(computeMatchStatus(m.scores || [], "A", "B", m.startHole || 0, r.totalHoles || 18, r.pointValue ?? 1, r.allowExtraHoles || false, m.extra || []))) n++;
  }
  return n;
}

// With three or four teams there's no single number to win, so each standings
// row says where it stands against the leader instead:
//   behind     points behind the leader (0 for the leader and anyone tied with it)
//   clinched   this team has won: no other team's best finish can catch it
//   tiedLead   level with another team at the top
//   out        can no longer catch the leader
// `rows` are standings() rows (actual, ceiling), sorted best first.
export function leaderGaps(rows) {
  const top = rows.length ? Math.max(...rows.map(r => r.actual)) : 0;
  const leaders = rows.filter(r => r.actual === top);
  return Object.fromEntries(rows.map(r => {
    const others = rows.filter(o => o !== r);
    const clinched = others.length > 0 && others.every(o => r.actual > o.ceiling);
    return [r.team.id, {
      behind: top - r.actual,
      clinched,
      tiedLead: r.actual === top && leaders.length > 1,
      out: others.some(o => o.actual > r.ceiling),
    }];
  }));
}

// Scorecards order: best score to par first, more holes played breaking a tie
// for display order only; players level to par share a position ("T2").
// Rows: { name, toPar, holesPlayed }. Players yet to start are left out.
export function rankPlayers(rows) {
  const started = rows.filter(r => r.holesPlayed > 0)
    .sort((a, b) => a.toPar - b.toPar || b.holesPlayed - a.holesPlayed || (a.name || "").localeCompare(b.name || ""));
  return started.map((r, i) => {
    const first = started.findIndex(x => x.toPar === r.toPar);
    const tied = started.filter(x => x.toPar === r.toPar).length > 1;
    return { ...r, pos: `${tied ? "T" : ""}${first + 1}` };
  });
}
