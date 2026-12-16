import { test } from "node:test";
import assert from "node:assert/strict";
import { standings, computeMatchStatus, missingHoles, formatMissing } from "./scoring.js";
import { countLive, isLiveState, leaderGaps, rankPlayers } from "./board.js";
import { summarizeCup } from "./cupSummary.js";

const teams4 = ["W", "U", "G", "K"].map(id => ({ id, name: id, short: id }));
const H = n => Array(n).fill("A");
const match = (id, teamA, teamB, scores = []) => ({ id, roundIdx: 0, teamA, teamB, scores: Array.from({ length: 18 }, (_, i) => scores[i] ?? null) });

// 1. Win target with 4 teams
test("4 teams, nothing played: every team's max is its whole schedule, so no fixed 'win' number", () => {
  // Each team plays each other team once at 2 points: 6 matches, 12 points.
  const pairs = [["W", "U"], ["W", "G"], ["W", "K"], ["U", "G"], ["U", "K"], ["G", "K"]];
  const days = [{ rounds: [{ pointValue: 2 }], matches: pairs.map(([a, b], i) => match(1101 + i, a, b)) }];
  const { rows, totalPoints } = standings(days, teams4);
  assert.equal(totalPoints, 12);
  // The old WIN number was the highest max: 6, the same as every team's max.
  assert.deepEqual(rows.map(r => r.ceiling), [6, 6, 6, 6]);
  const g = leaderGaps(rows);
  for (const t of teams4) assert.deepEqual(g[t.id], { behind: 0, clinched: false, tiedLead: true, out: false });
});

test("4 teams: points behind the leader, then clinched once nobody can catch them", () => {
  const pairs = [["W", "U"], ["W", "G"], ["W", "K"], ["U", "G"], ["U", "K"], ["G", "K"]];
  // W wins its first two (4 pts); U beats G (2 pts); the rest unplayed.
  const won = [H(10), H(10), [], H(10), [], []];
  const days = [{ rounds: [{ pointValue: 2 }], matches: pairs.map(([a, b], i) => match(1101 + i, a, b, won[i])) }];
  const { rows } = standings(days, teams4);
  const g = leaderGaps(rows);
  assert.equal(g.W.behind, 0);
  assert.equal(g.U.behind, 2);
  assert.equal(g.G.behind, 4);
  assert.equal(g.W.clinched, false); // U can still reach 6
  // W wins its third: 6 points, and U's best is now 4.
  won[2] = H(10);
  const days2 = [{ rounds: [{ pointValue: 2 }], matches: pairs.map(([a, b], i) => match(1101 + i, a, b, won[i])) }];
  const g2 = leaderGaps(standings(days2, teams4).rows);
  assert.equal(g2.W.clinched, true);
  assert.equal(g2.G.out, true);
});

// 2. Live count: Home and the cup page agree, and a match with a gap counts
test("a match with a missing hole that isn't final counts as live, everywhere", () => {
  const gap = ["A", "A", null, "B"];
  assert.equal(computeMatchStatus(gap).state, "gap");
  assert.equal(isLiveState(computeMatchStatus(gap)), true);
  assert.equal(isLiveState(computeMatchStatus(H(10))), false); // 10 up with 8 to play: final
  const cup = {
    meta: { teams: [{ id: "A", name: "Eagles" }, { id: "B", name: "Hawks" }] },
    days: [{ label: "Saturday", rounds: [{ format: "2v2 Best Ball" }] }],
    matches: { m1101: {}, m1102: {}, m1103: {} },
    scores: { m1101: { scores: ["A", "H"] }, m1102: { scores: gap }, m1103: { scores: H(10) } },
  };
  const sum = summarizeCup(cup);
  const days = [{ rounds: [{}], matches: [1, 2, 3].map(i => ({ id: 1100 + i, roundIdx: 0, scores: cup.scores[`m110${i}`].scores })) }];
  assert.equal(sum.live, 2);
  assert.equal(countLive(days), 2);
});

// 3. Missing-score warning lists every gap
test("missing holes: every gap before the last scored hole", () => {
  const s = Array(18).fill(null);
  for (const i of [0, 1, 3, 4, 5, 6, 7, 8, 9, 14]) s[i] = "H";
  assert.deepEqual(missingHoles(s), [3, 11, 12, 13, 14]);
  assert.equal(formatMissing(missingHoles(s)), "Holes 3, 11-14 missing");
  assert.equal(formatMissing([7]), "Hole 7 missing");
  assert.equal(computeMatchStatus(s).sublabel, "Holes 3, 11-14 missing");
  // A shotgun start on 17: 17, 18, 1, 2 … the run 18 → 1 is consecutive.
  const t = Array(18).fill(null);
  t[16] = "A"; t[2] = "B";
  assert.deepEqual(missingHoles(t, 16), [18, 1, 2]);
  assert.equal(formatMissing(missingHoles(t, 16)), "Holes 18-2 missing");
});

// 4. Scorecards: rank by score to par, ties share a position
test("scorecards rank by score to par, not holes played", () => {
  const r = rankPlayers([
    { name: "Long", toPar: 4, holesPlayed: 18 },
    { name: "Short", toPar: -1, holesPlayed: 6 },
    { name: "Even A", toPar: 0, holesPlayed: 12 },
    { name: "Even B", toPar: 0, holesPlayed: 9 },
    { name: "Not yet", toPar: 0, holesPlayed: 0 },
  ]);
  assert.deepEqual(r.map(x => [x.name, x.pos]), [["Short", "1"], ["Even A", "T2"], ["Even B", "T2"], ["Long", "4"]]);
});

// Home: a cup whose dates have passed but never finished is Past, "Unfinished"
test("unfinished cups past their dates go in Past, marked Unfinished, missing scores and all", () => {
  const cup = {
    meta: { startDate: "2026-12-12", teams: [{ id: "A", name: "CBS" }, { id: "B", name: "HBS" }] },
    days: [{ label: "Friday", rounds: [{}] }, { label: "Saturday", rounds: [{}] }, { label: "Sunday", rounds: [{}] }],
    matches: { m1101: {}, m1102: {} },
    scores: { m1101: { scores: ["A", null, "B"] } }, // a gap: counts as live while the cup is on
  };
  const at = s => new Date(`${s}T12:00:00`).getTime();
  const during = summarizeCup(cup, at("2026-12-14")); // the last day
  assert.equal(during.unfinished, false);
  assert.equal(during.past, false);
  assert.equal(during.live, 1);
  const after = summarizeCup(cup, at("2026-12-15"));
  assert.equal(after.unfinished, true);
  assert.equal(after.past, true);
  assert.equal(after.status, "Unfinished");
  // No date set: never assumed to be over.
  const undated = summarizeCup({ ...cup, meta: { ...cup.meta, startDate: undefined } }, at("2030-01-01"));
  assert.equal(undated.past, false);
});
