#!/usr/bin/env node
/**
 * CBS Ryder Cup 2027 roster seed: run on your own computer, never deployed.
 *
 * Builds the cup (four teams, 48 players, 54 matches) from cbsCup2027.json, the
 * trip-sheet export, next to this file. That file and cbs2027.local.json (cup id,
 * invite code, admins) are gitignored: they hold real names, handicaps and
 * payment status and stay on this computer.
 *
 *   node local/seed/cbs2027.mjs              dry run: shows what would change, writes nothing
 *   node local/seed/cbs2027.mjs --verbose    dry run, listing every player and match that changes
 *   node local/seed/cbs2027.mjs --write      the same, then asks you to type WRITE before writing
 *
 * --write needs a Firebase service account: set GOOGLE_APPLICATION_CREDENTIALS to
 * its JSON file. After the draft, fill in each guest's `team` and the match
 * players in the JSON and run it again. A re-run rewrites the teams' names and
 * colors, the players and the matches; days and courses are kept (course edits
 * made in the app survive), and so is each match's starting hole. It refuses, dry run or not, once any score exists.
 *
 * Match IDs follow the app scheme m${(dayIdx+1)*1000 + (roundIdx+1)*100 + n}:
 *   Fri m1101–m1112 · Sat AM m2101–m2106 · Sat PM m2201–m2212 · Sun m3101–m3124
 *   (Sunday singles in pairs that share a tee time, each the other's companion).
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { teamsToMeta } from "../../src/utils/teams.js";
import { matchStrokes } from "../../src/utils/scoring.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = "https://cbs-ryder-cup-default-rtdb.firebaseio.com";
const args = new Set(process.argv.slice(2));
const WRITE = args.has("--write"), VERBOSE = args.has("--verbose");

const readJson = f => JSON.parse(fs.readFileSync(path.join(here, f), "utf8"));
const sheet = readJson("cbsCup2027.json");
const conf = readJson("cbs2027.local.json");
const CUP = conf.cupId;

// ── What the cup should look like ────────────────────────────────────────────
const placeholderCourse = name => ({ name, par: Array(18).fill(4), hcp: Array.from({ length: 18 }, (_, i) => i + 1) });
const roundById = id => sheet.rounds.find(r => r.id === id);
const fri = roundById("fri"), satAm = roundById("sat_am"), satPm = roundById("sat_pm"), sun = roundById("sun");
const days = [
  { label: "Friday — Best Ball", rounds: [{ format: "2v2 Best Ball", course: placeholderCourse(fri.course) }] },
  { label: "Saturday — 36 Holes", rounds: [
    { format: "2v2 Best Ball", course: placeholderCourse(satAm.course) },
    { format: "2v2 Best Ball", course: placeholderCourse(satPm.course) },
  ] },
  { label: "Sunday — Singles", rounds: [{ format: "Singles", course: placeholderCourse(sun.course) }] },
];
const captainTeam = Object.fromEntries(sheet.teams.map(t => [t.captain, t.id]));
const hcpOf = name => sheet.guests.find(g => g.name === name)?.handicap_value ?? 0;
function teeTime(iso) {
  if (!iso) return "";
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
const slot = name => ({ name: name || "", hcp: name ? hcpOf(name) : 0 });
function bestBall(g) {
  const m = g.matches[0];
  const [a1, a2] = [0, 1].map(i => slot(m.team1_players[i]));
  const [b1, b2] = [0, 1].map(i => slot(m.team2_players[i]));
  return { teeTime: teeTime(g.tee_time), format: "2v2 Best Ball", teamA: m.team1, teamB: m.team2,
    player1a: a1.name, hcp1a: a1.hcp, player1b: a2.name, hcp1b: a2.hcp, player2a: b1.name, hcp2a: b1.hcp, player2b: b2.name, hcp2b: b2.hcp, companionId: null };
}
function single(g, m, companionId) {
  const a = slot(m.player1), b = slot(m.player2);
  return { teeTime: teeTime(g.tee_time), format: "Singles", teamA: m.team1, teamB: m.team2,
    player1a: a.name, hcp1a: a.hcp, player1b: null, hcp1b: 0, player2a: b.name, hcp2a: b.hcp, player2b: null, hcp2b: 0, companionId };
}
const stroked = (m, round) => (m.player1a && m.player2a ? { ...m, ...matchStrokes(m, hcpOf, round.course, m.format) } : m);
function buildMatches() {
  const matches = {};
  fri.groups.forEach((g, i) => { matches[`m${1101 + i}`] = bestBall(g); });
  satAm.groups.forEach((g, i) => { matches[`m${2101 + i}`] = bestBall(g); });
  satPm.groups.forEach((g, i) => { matches[`m${2201 + i}`] = bestBall(g); });
  sun.groups.forEach((g, i) => {
    const id = 3101 + i * 2;
    matches[`m${id}`] = single(g, g.matches[0], id + 1);
    matches[`m${id + 1}`] = single(g, g.matches[1], id);
  });
  const roundOf = id => { const n = parseInt(id.slice(1)); return days[Math.floor(n / 1000) - 1].rounds[Math.floor((n % 1000) / 100) - 1]; };
  for (const id of Object.keys(matches)) matches[id] = stroked(matches[id], roundOf(id));
  return matches;
}
function buildPlayers() {
  const players = {};
  for (const g of sheet.guests) players[g.name.toLowerCase().replace(/\s+/g, "_")] = { name: g.name, team: g.team || captainTeam[g.name] || null, hcp: g.handicap_value ?? 0 };
  return players;
}
const teamMeta = teamsToMeta(sheet.teams.map(({ id, name, color }) => ({ id, name, color, short: id.toUpperCase() })));
const want = { players: buildPlayers(), matches: buildMatches() };

// ── What the cup looks like now (cups are readable without signing in) ──────
const getJson = async p => { const r = await fetch(`${DB}/${p}.json`); if (!r.ok) throw new Error(`read ${p}: ${r.status}`); return r.json(); };
const [meta, scores, players, matches] = await Promise.all([
  getJson(`cups/${CUP}/meta`), getJson(`cups/${CUP}/scores`), getJson(`cups/${CUP}/players`), getJson(`cups/${CUP}/matches`),
]);
const hasScores = scores && Object.values(scores).some(s => s && Object.keys(s).some(k => !/^hcp/.test(k) && s[k] != null));
if (hasScores) { console.error(`Refusing: ${CUP} already has scores. Nothing was written.`); process.exit(1); }

// Fields the sheet doesn't define (a group's starting hole, set in the app) are
// kept from the live match rather than wiped.
const KEEP = ["startHole"];
for (const [id, m] of Object.entries(want.matches)) for (const f of KEEP) if (matches?.[id]?.[f] != null && m[f] == null) m[f] = matches[id][f];

// ── The difference ──────────────────────────────────────────────────────────
const norm = v => JSON.stringify(v ?? null);
const diffKeys = (a = {}, b = {}) => {
  const added = Object.keys(b).filter(k => !(k in a)), removed = Object.keys(a).filter(k => !(k in b));
  const changed = Object.keys(b).filter(k => k in a && norm(a[k]) !== norm(b[k]));
  return { added, removed, changed };
};
const fieldDiff = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(f => norm(a[f]) !== norm(b[f]));
const teamFields = ["teams", "teamAName", "teamAColor", "teamAShort", "teamBName", "teamBColor", "teamBShort"];
const metaChanged = meta ? teamFields.filter(f => norm(meta[f]) !== norm(teamMeta[f])) : teamFields;
const pd = diffKeys(players || {}, want.players), md = diffKeys(matches || {}, want.matches);

console.log(`\n${CUP}: ${meta ? "exists" : "does not exist yet (would be created)"}, no scores.`);
console.log(`Teams: ${metaChanged.length ? `would update ${metaChanged.join(", ")}` : "no change"}`);
console.log(`Players: ${Object.keys(want.players).length} in the sheet; ${pd.added.length} added, ${pd.removed.length} removed, ${pd.changed.length} changed`);
console.log(`Matches: ${Object.keys(want.matches).length} in the sheet; ${md.added.length} added, ${md.removed.length} removed, ${md.changed.length} changed`);
if (VERBOSE) {
  for (const k of pd.added) console.log(`  + player ${want.players[k].name} (team ${want.players[k].team || "none"}, ${want.players[k].hcp})`);
  for (const k of pd.removed) console.log(`  - player ${players[k].name}`);
  for (const k of pd.changed) console.log(`  ~ player ${want.players[k].name}: ${fieldDiff(players[k], want.players[k]).map(f => `${f} ${norm(players[k][f])} → ${norm(want.players[k][f])}`).join(", ")}`);
  for (const k of md.added) console.log(`  + match ${k}`);
  for (const k of md.removed) console.log(`  - match ${k}`);
  for (const k of md.changed) console.log(`  ~ match ${k}: ${fieldDiff(matches[k], want.matches[k]).join(", ")}`);
} else if (pd.changed.length || md.changed.length) console.log("(--verbose lists each change)");

if (!WRITE) { console.log("\nDry run: nothing was written. Add --write to apply.\n"); process.exit(0); }
if (!metaChanged.length && !pd.added.length && !pd.removed.length && !pd.changed.length && !md.added.length && !md.removed.length && !md.changed.length) {
  console.log("\nNothing to write.\n"); process.exit(0);
}

// ── Write, after asking ─────────────────────────────────────────────────────
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error("--write needs GOOGLE_APPLICATION_CREDENTIALS set to a service account JSON file."); process.exit(1); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`\nType WRITE to apply these changes to ${CUP}: `);
rl.close();
if (answer.trim() !== "WRITE") { console.log("Cancelled. Nothing was written."); process.exit(0); }

const { initializeApp, applicationDefault } = await import("firebase-admin/app");
const { getDatabase } = await import("firebase-admin/database");
const db = getDatabase(initializeApp({ credential: applicationDefault(), databaseURL: DB }));
const base = db.ref(`cups/${CUP}`);
// Scores can arrive while you were reading the summary: check once more.
const latest = (await base.child("scores").get()).val();
if (latest && Object.values(latest).some(s => s && Object.keys(s).some(k => !/^hcp/.test(k) && s[k] != null))) { console.error("Refusing: scores were entered in the meantime. Nothing was written."); process.exit(1); }
if (meta) {
  await base.child("meta").update(teamMeta);
  await base.child("players").set(want.players);
  await base.child("matches").set(want.matches);
} else {
  if (!conf.adminUid) { console.error("Creating the cup needs adminUid in cbs2027.local.json (your Firebase user id)."); process.exit(1); }
  const owner = (await db.ref(`inviteCodes/${conf.inviteCode}`).get()).val();
  if (owner && owner !== CUP) { console.error(`Invite code ${conf.inviteCode} is already taken.`); process.exit(1); }
  const createdAt = Date.now();
  await base.child("meta").set({ name: sheet.event, ...teamMeta, inviteCode: conf.inviteCode, status: "active", adminPlayers: conf.adminPlayers, createdBy: conf.adminUid, createdAt });
  await base.child("players").set(want.players);
  for (let i = 0; i < days.length; i++) await base.child(`days/${i}`).set(days[i]);
  await base.child("matches").set(want.matches);
  await db.ref(`inviteCodes/${conf.inviteCode}`).set(CUP);
  await db.ref(`users/${conf.adminUid}/cups/${CUP}`).set({ name: sheet.event, teams: teamMeta.teams, teamAName: teamMeta.teamAName, teamBName: teamMeta.teamBName, createdAt });
}
console.log(`Written: ${Object.keys(want.players).length} players, ${Object.keys(want.matches).length} matches.`);
process.exit(0);
