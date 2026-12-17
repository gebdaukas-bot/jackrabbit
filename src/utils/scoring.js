export const GOLD = "var(--accent)"; // Fairway accent (the old gold name is kept for imports)

// Shamble: both players drive, the team picks the better drive, then each plays
// their own ball in. Scored like a best ball (lower net of the pair wins the
// hole), but each player only gets this share of their course handicap. Some
// clubs use 0.80–0.85 instead.
export const SHAMBLE_ALLOWANCE = 0.75;

// The share of a player's handicap a format plays off.
export function hcpAllowance(format) {
  return format === "Shamble" ? SHAMBLE_ALLOWANCE : 1;
}

// Course handicap from a handicap index, as GHIN / the World Handicap System
// works it out: index × slope/113 + (rating − par), rounded to a whole number.
// A course with no slope/rating on file plays as a neutral 113/par.
// A 9-hole round uses half the index and half the rating (a course's stored
// rating for a nine is twice that nine's published rating) against the par of
// the nine holes actually played, which needn't be half the course's par.
export function courseHcp(index, course, totalHoles = 18, startHole = 0) {
  const pars = course?.par || [];
  const fullPar = pars.reduce((a, b) => a + b, 0) || 72;
  const share = totalHoles / 18;
  const par = totalHoles < 18 && pars.length === 18
    ? Array.from({ length: totalHoles }, (_, k) => pars[(startHole + k) % 18]).reduce((a, b) => a + b, 0)
    : fullPar * share;
  const slope = course?.slope || 113;
  const rating = course?.rating ? course.rating * share : par;
  return Math.round((Number(index) || 0) * share * (slope / 113) + (rating - par));
}

// A player's playing handicap: their (rounded) course handicap times the
// format's allowance, rounded again (13 × 75% = 9.75 → 10).
export function playingHcp(hcp, format) {
  return Math.round((Number(hcp) || 0) * hcpAllowance(format));
}

// Match-play strokes: the lowest playing handicap plays off zero and everyone
// else gets the difference. Takes and returns an array of playing handicaps.
export function strokesOffLow(hcps) {
  const low = Math.min(...hcps);
  return hcps.map(h => h - low);
}

// The strokes each player in a match receives, from their handicap indexes: each
// index becomes a course handicap (slope and rating of the tees being played),
// then the format's allowance, and the lowest in the match plays off zero.
// Scramble sides play off 35% of the lower + 15% of the higher. `indexOf(name)`
// gives a player's index; `course` carries par/stroke index and slope/rating.
// Returns { hcp1a, hcp1b, hcp2a, hcp2b }.
export function matchStrokes(m, indexOf, course, format, totalHoles = 18) {
  const ph = name => playingHcp(courseHcp(indexOf(name) || 0, course, totalHoles, m.startHole || 0), format);
  const [p1a, p1b, p2a, p2b] = [m.player1a, m.player1b, m.player2a, m.player2b].map(ph);
  // Singles store null for the second slots; a fourball not yet filled in has "".
  const singles = m.player1b == null && m.player2b == null;
  if (format === "Scramble" && !singles) {
    const side = (x, y) => Math.round(0.35 * Math.min(x, y) + 0.15 * Math.max(x, y));
    const [a, b] = strokesOffLow([side(p1a, p1b), side(p2a, p2b)]);
    return { hcp1a: a, hcp1b: 0, hcp2a: b, hcp2b: 0 };
  }
  if (singles) {
    const [a, b] = strokesOffLow([p1a, p2a]);
    return { hcp1a: a, hcp1b: 0, hcp2a: b, hcp2b: 0 };
  }
  // Empty slots (a pairing not filled in yet) don't count toward the low man.
  const named = [m.player1a, m.player1b, m.player2a, m.player2b].map(Boolean);
  const vals = [p1a, p1b, p2a, p2b];
  const low = Math.min(...vals.filter((_, i) => named[i]));
  const [a1, b1, a2, b2] = vals.map((v, i) => (named[i] ? v - low : 0));
  return { hcp1a: a1, hcp1b: b1, hcp2a: a2, hcp2b: b2 };
}

// Strokes a player receives on a hole. They go to the hardest of the holes
// being played first, in stroke-index order, one per hole, then round again —
// so in a 9-hole round the nine holes rank 1–9 between themselves, and a
// 10-stroke player gets one on every hole plus a second on the hardest.
export function strokesOnHole(strokes, hole, course, startHole = 0, totalHoles = 18) {
  const n = Math.round(Number(strokes) || 0);
  if (n <= 0) return 0;
  const si = h => Number(course?.hcp?.[h]) || 99;
  const played = Array.from({ length: totalHoles }, (_, k) => (startHole + k) % 18);
  const rank = 1 + played.filter(h => si(h) < si(hole) || (si(h) === si(hole) && h < hole)).length;
  return Math.floor(n / totalHoles) + (rank <= n % totalHoles ? 1 : 0);
}

export function netScore(gross, strokes) {
  return gross - strokes;
}

// Holes with no score that come before the last scored hole, in play order
// (hole numbers, 1-based): the gaps a "Missing Score" match needs filled.
// Points as decimals: 16.5, -1.5; whole numbers stay whole ("18").
export function fmtPts(n) {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function missingHoles(scores, startHole = 0, totalHoles = 18) {
  const order = Array.from({ length: totalHoles }, (_, k) => (startHole + k) % 18);
  let last = -1;
  order.forEach((h, k) => { if (scores?.[h] != null) last = k; });
  return order.slice(0, last + 1).filter(h => scores?.[h] == null).map(h => h + 1);
}

// "Hole 3 missing", "Holes 11-14 missing", "Holes 3, 11-14 missing". Runs follow
// play order, so a shotgun start's 18 → 1 counts as consecutive.
export function formatMissing(holes) {
  if (!holes?.length) return "";
  const runs = [];
  for (const h of holes) {
    const r = runs[runs.length - 1];
    if (r && (h === r[1] + 1 || (r[1] === 18 && h === 1))) r[1] = h; else runs.push([h, h]);
  }
  const txt = runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
  return `${holes.length === 1 ? "Hole" : "Holes"} ${txt} missing`;
}

export function computeMatchStatus(scores, teamAShort = "TEAM A", teamBShort = "TEAM B", startHole = 0, totalHoles = 18, pointValue = 1, allowExtraHoles = false, extraHoles = []) {
  let lead = 0, holesPlayed = 0;
  let closingLead = null, closingHolesPlayed = null;
  let gapHole = null;
  // Play order runs startHole, startHole+1, ... wrapping back to startHole-1 (shotgun/split
  // starts don't necessarily tee off on hole 1), for totalHoles holes (9-hole rounds don't
  // play all 18) — walk holes in that order, not raw array index order.
  for (let k = 0; k < totalHoles; k++) {
    const i = (startHole + k) % 18;
    const s = scores[i];
    if (s === null || s === undefined) {
      for (let j = k + 1; j < totalHoles; j++) {
        const ij = (startHole + j) % 18;
        if (scores[ij] !== null && scores[ij] !== undefined) { gapHole = i; break; }
      }
      break;
    }
    holesPlayed++;
    if (s === "A") lead++; else if (s === "B") lead--;
    // Only an early clinch if holes genuinely remain after this one — finishing
    // dead level-or-not on the very last hole of regulation is a normal finish
    // (reported as "X UP"), not a dormie-style close-out ("X & Y").
    const remaining = totalHoles - holesPlayed;
    if (closingLead === null && remaining > 0 && Math.abs(lead) > remaining) {
      closingLead = lead;
      closingHolesPlayed = holesPlayed;
    }
  }
  const abs = Math.abs(lead);
  const leader = lead > 0 ? "A" : lead < 0 ? "B" : null;
  const lName  = leader === "A" ? teamAShort : leader === "B" ? teamBShort : null;
  const ptLabel = pointValue === 1 ? "1 point" : `${pointValue} point${pointValue === 1 ? "" : "s"}`;
  const halvedLabel = `${fmtPts(pointValue / 2)} pt each`;
  if (holesPlayed === 0 && gapHole === null) return { shortLabel:"—", longLabel:"Not Started", sublabel:"", state:"pending", leader:null, up:0, holesPlayed, lead };
  if (gapHole !== null) { const missing = missingHoles(scores, startHole, totalHoles); return { shortLabel:"⚠", longLabel:"Missing Score", sublabel:formatMissing(missing), missing, state:"gap", leader, up:abs, holesPlayed, lead }; }
  if (closingLead !== null) {
    const cAbs = Math.abs(closingLead);
    const cRem = totalHoles - closingHolesPlayed;
    const cLeader = closingLead > 0 ? "A" : "B";
    const cLName  = cLeader === "A" ? teamAShort : teamBShort;
    return { shortLabel:`${cAbs}&${cRem}`, longLabel:`${cLName} WIN`, sublabel:`${cAbs}&${cRem}`, state:"complete", leader:cLeader, up:cAbs, holesPlayed, lead };
  }
  if (holesPlayed === totalHoles) {
    if (!leader) {
      // Regulation ends all square — if this match allows sudden death, keep going
      // through extraHoles (each entry "A"/"B"/"H") until someone wins a hole outright.
      if (allowExtraHoles) {
        let ePlayed = 0;
        for (const es of extraHoles) {
          ePlayed++;
          if (es === "A" || es === "B") {
            const eName = es === "A" ? teamAShort : teamBShort;
            return { shortLabel:"1UP", longLabel:`${eName} WIN`, sublabel:`1 UP (${totalHoles + ePlayed} holes)`, state:"complete", leader:es, up:1, holesPlayed:totalHoles + ePlayed, lead:es === "A" ? 1 : -1 };
          }
        }
        return { shortLabel:"AS", longLabel:"PLAYOFF", sublabel:`Extra hole ${ePlayed + 1}`, state:"extra", leader:null, up:0, holesPlayed:totalHoles + ePlayed, lead:0 };
      }
      return { shortLabel:"AS", longLabel:"HALVED", sublabel:halvedLabel, state:"halved", leader:null, up:0, holesPlayed, lead:0 };
    }
    return { shortLabel:`${abs}UP`, longLabel:`${lName} WIN`, sublabel:`${abs} UP`, state:"complete", leader, up:0, holesPlayed, lead };
  }
  if (!leader) return    { shortLabel:"AS", longLabel:"ALL SQUARE", sublabel:`Thru ${holesPlayed}`, state:"live", leader:null, up:0, holesPlayed, lead:0 };
  return                 { shortLabel:`${abs}UP`, longLabel:lName, sublabel:`${abs} UP • Thru ${holesPlayed}`, state:"live", leader, up:abs, holesPlayed, lead };
}

// Cup standings across any number of teams.
//
// Each match is A-vs-B between two of the cup's teams (see utils/teams.js), so a
// side's result is credited to whichever team holds that side in that match.
// Returns point totals keyed by team id: `actual` counts only finished matches,
// `proj` also credits the current leader of every match still in progress.
export function computeAllPoints(days, teams) {
  const ids = teams.map(t => t.id);
  const actual = Object.fromEntries(ids.map(id => [id, 0]));
  const proj   = Object.fromEntries(ids.map(id => [id, 0]));
  // Points still on the table for each team — what it could add if it won every
  // one of its matches that hasn't finished yet.
  const remaining = Object.fromEntries(ids.map(id => [id, 0]));
  // The same, split by opponent: remainingVs[a][b] is what's left between a and b.
  const remainingVs = Object.fromEntries(ids.map(id => [id, Object.fromEntries(ids.map(o => [o, 0]))]));
  let totalPoints = 0;

  for (const day of days) for (const m of day.matches) {
    const round = day.rounds?.[m.roundIdx ?? 0] || {};
    const pv = round.pointValue ?? 1;
    // Fall back to the first two teams for matches with no explicit assignment
    // (every match in a legacy two-team cup).
    const aId = ids.includes(m.teamA) ? m.teamA : ids[0];
    const bId = ids.includes(m.teamB) ? m.teamB : ids[1] ?? ids[0];
    const aShort = teams.find(t => t.id === aId)?.short;
    const bShort = teams.find(t => t.id === bId)?.short;
    totalPoints += pv;

    const s = computeMatchStatus(m.scores, aShort, bShort, m.startHole || 0, round.totalHoles || 18);
    const credit = (bucket, id, v) => { bucket[id] += v; };
    if (s.state === "complete") {
      const w = s.leader === "A" ? aId : bId;
      credit(actual, w, pv); credit(proj, w, pv);
    } else if (s.state === "halved") {
      credit(actual, aId, pv/2); credit(actual, bId, pv/2);
      credit(proj,   aId, pv/2); credit(proj,   bId, pv/2);
    } else {
      credit(remaining, aId, pv); credit(remaining, bId, pv);
      if (aId !== bId) { remainingVs[aId][bId] += pv; remainingVs[bId][aId] += pv; }
      if (s.state === "live" || s.state === "gap") {
        if (s.leader === "A")      credit(proj, aId, pv);
        else if (s.leader === "B") credit(proj, bId, pv);
        else { credit(proj, aId, pv/2); credit(proj, bId, pv/2); }
      }
    }
  }
  return { actual, proj, remaining, remainingVs, totalPoints };
}

// Teams ordered for the standings board: most points first, then projected, then
// cup order so the list never jitters between equal teams.
export function standings(days, teams) {
  const { actual, proj, remaining, remainingVs, totalPoints: played } = computeAllPoints(days, teams);
  // Starting points (team.bonus) count as already won, and toward the total.
  const bonus = t => Number(t.bonus) || 0;
  const totalPoints = played + teams.reduce((s, t) => s + bonus(t), 0);
  const rows = teams.map((t, i) => ({
    team: t, actual: (actual[t.id] || 0) + bonus(t), proj: (proj[t.id] || 0) + bonus(t),
    // The most this team can still finish on.
    ceiling: (actual[t.id] || 0) + bonus(t) + (remaining[t.id] || 0),
    order: i,
  }));
  rows.sort((x, y) => y.actual - x.actual || y.proj - x.proj || x.order - y.order);

  // A team has won the cup once it is clear of every rival's best possible
  // finish. With two teams that is exactly the familiar "more than half the
  // points" rule; with three or four it is the same idea generalized.
  const winner = rows.find(r => rows.every(o => o.team.id === r.team.id || r.actual > o.ceiling))?.team || null;
  // Otherwise, who the current projection has winning — only called out when one
  // team is projected clear of the rest.
  const byProj = [...rows].sort((x, y) => y.proj - x.proj || x.order - y.order);
  const projWinner = winner ? null
    : byProj.length > 1 && byProj[0].proj > byProj[1].proj ? byProj[0].team : null;

  // The classic "WIN: 14.5" target: half the points plus a half wins it head-to-head.
  const winTarget = teams.length === 2 ? totalPoints / 2 + 0.5 : null;

  // With three or four teams there is no fixed number, so each team gets its own:
  // `toWin` is the total that guarantees the cup however the rest goes, and
  // `out` means it can no longer finish level with the leader.
  for (const r of rows) {
    r.toWin = clinchTarget(r, rows, remaining[r.team.id] || 0, remainingVs[r.team.id] || {});
    r.out = rows.some(o => o !== r && o.actual > r.ceiling);
  }

  return { rows, totalPoints, winner, projWinner, winTarget };
}

// The fewest points team `r` must add to be sure of the cup, as a total, or null
// if no haul of its own is enough (it also needs other results to go its way).
//
// Against each rival the worst case is that r's points come from matches against
// other teams, leaving that rival's ceiling untouched; only once those run out do
// r's points (from beating the rival head-to-head) also come off the rival's best.
// Two teams reduce to the familiar half-plus-a-half.
function clinchTarget(r, rows, left, leftVs) {
  for (let x = 0; x <= left; x += 0.5) {
    const safe = rows.every(o => o === r ||
      r.actual + x > o.ceiling - Math.max(0, x - (left - (leftVs[o.team.id] || 0))));
    if (safe) return r.actual + x;
  }
  return null;
}

// Status labels above are uppercase words (notifications and tests read them);
// on screen they read in sentence case: "HERN WIN" → "HERN wins", "2 UP" → "2 up".
export function sentenceLabel(s) {
  return String(s || "")
    .replace(/\bWIN\b/g, "wins").replace(/\bUP\b/g, "up")
    .replace(/\bALL SQUARE\b/g, "All square").replace(/\bHALVED\b/g, "Halved").replace(/\bPLAYOFF\b/g, "Playoff")
    .replace(/\bNot Started\b/g, "Not started").replace(/\bMissing Score\b/g, "Missing score");
}
