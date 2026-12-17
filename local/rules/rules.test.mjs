// Emulator tests for database.rules.json (never touches the live database).
import test, { before, after, beforeEach } from "node:test";
import fs from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { ref, set, get, update } from "firebase/database";

let env;
const CUP = "cupx", CODE = "CODE1234";
before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-dormie", database: { host: "127.0.0.1", port: 9123, rules: fs.readFileSync(new URL("../../database.rules.json", import.meta.url), "utf8") } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.database();
    await set(ref(db), {
      cups: { [CUP]: {
        meta: { name: "Cup X", createdBy: "creator", inviteCode: CODE, adminUids: { admin: true }, adminPlayers: ["Cre Ator", "Ad Min"], teams: [{ id: "A", name: "A", color: "#C8102E" }, { id: "B", name: "B", color: "#003087" }] },
        players: { p1: { name: "Pat One", team: "A", hcp: 5 } },
        days: { 0: { label: "Friday", rounds: [{ format: "2v2 Best Ball" }] } },
        matches: { m1101: { player1a: "Pat One", teeTime: "8:00 AM" }, m1102: { player1a: "X", teeTime: "8:10 AM" } },
        scores: { m1101: { scores: ["A"], hcp1a: 0 } },
        warmupScores: { r1: { g0: { h0: 4 } } },
        contests: { "d0r0-ld": { name: "Pat One", type: "ld" } },
      } },
      inviteCodes: { [CODE]: CUP },
      users: { member: { cups: { [CUP]: { name: "Cup X", inviteCode: CODE } } }, admin: { cups: { [CUP]: { name: "Cup X", inviteCode: CODE } } }, creator: { cups: { [CUP]: { name: "Cup X" } } } },
    });
  });
});
const as = uid => env.authenticatedContext(uid).database();
const p = (db, path) => ref(db, path);
const C = `cups/${CUP}`;
const score = { scores: ["A", "H"], hcp1a: 0, hcp1b: 0, hcp2a: 0, hcp2b: 0, grossP1a: [4, 5] };

// ── What app 1.4 does ────────────────────────────────────────────────────────
test("1.4: create a cup (meta first, then players, days, matches, code, own list)", async () => {
  const db = as("newcreator"), Y = "cupy";
  await assertSucceeds(set(p(db, `cups/${Y}/meta`), { name: "Y", createdBy: "newcreator", createdAt: 1, inviteCode: "NEWCODE1", status: "active", adminPlayers: ["Me"], teams: [] }));
  await assertSucceeds(set(p(db, `cups/${Y}/players`), { me: { name: "Me" } }));
  await assertSucceeds(set(p(db, `cups/${Y}/days/0`), { label: "Day 1" }));
  await assertSucceeds(set(p(db, `cups/${Y}/matches`), { m1101: { player1a: "Me" } }));
  await assertSucceeds(set(p(db, "inviteCodes/NEWCODE1"), Y));
  await assertSucceeds(set(p(db, `users/newcreator/cups/${Y}`), { name: "Y", createdAt: 1 }));
});
test("1.4: can't create a cup in someone else's name", async () => {
  await assertFails(set(p(as("mallory"), "cups/cupz/meta"), { name: "Z", createdBy: "creator", inviteCode: "ZZZZZZZZ" }));
});
test("1.4: join with the code (reads the code and meta, writes membership)", async () => {
  const db = as("newbie");
  await assertSucceeds(get(p(db, `inviteCodes/${CODE}`)));
  const meta = (await get(p(db, `${C}/meta`))).val();
  await assertSucceeds(set(p(db, `users/newbie/cups/${CUP}`), { name: meta.name, inviteCode: meta.inviteCode }));
});
test("1.4: joining with a wrong code fails", async () => {
  await assertFails(set(p(as("newbie"), `users/newbie/cups/${CUP}`), { name: "Cup X", inviteCode: "WRONG" }));
});
test("1.4: member enters a score, undoes it, ends early, resets one match", async () => {
  const db = as("member");
  await assertSucceeds(set(p(db, `${C}/scores/m1101`), score));
  await assertSucceeds(set(p(db, `${C}/scores/m1101`), { ...score, scores: ["A", null] }));      // undo
  await assertSucceeds(set(p(db, `${C}/scores/m1101`), { ...score, scores: Array(18).fill("H") })); // end early: rest halved
  await assertSucceeds(set(p(db, `${C}/scores/m1102`), { scores: ["B"], hcp1a: 3 }));            // handicap edit from score entry
  await assertSucceeds(set(p(db, `${C}/scores/m1102`), null));                                   // one match's scores reset
});
test("1.4: member warm-up and contests", async () => {
  const db = as("member");
  await assertSucceeds(update(p(db, `${C}/warmupScores/r1`), { g0: { h0: 3, h1: 5 } }));
  await assertSucceeds(set(p(db, `${C}/contests/d0r0-ctp`), { type: "ctp", name: "Pat One", inches: 70, at: 1 }));
});
test("1.4: listed admin edits setup (settings, admins list, players, days, matches)", async () => {
  const db = as("admin");
  await assertSucceeds(update(p(db, `${C}/meta`), { teams: [{ id: "A", name: "A2", color: "#000000" }], teamAName: "A2" }));
  await assertSucceeds(set(p(db, `${C}/meta/adminPlayers`), ["Cre Ator", "Ad Min", "New One"]));
  await assertSucceeds(update(p(db, `${C}/meta`), { startDate: "2027-02-26", logoUrl: "data:x", pushOff: true }));
  await assertSucceeds(set(p(db, `${C}/players`), { p1: { name: "Pat One", hcp: 6 } }));
  await assertSucceeds(set(p(db, `${C}/days/0`), { label: "Fri" }));
  await assertSucceeds(set(p(db, `${C}/matches/m1101`), { player1a: "Pat One", teeTime: "8:30 AM" }));
  await assertSucceeds(set(p(db, `${C}/matches/m1102`), null));
  await assertSucceeds(set(p(db, `${C}/scores/m1101`), score));
});
test("1.4: creator edits setup and manages admins", async () => {
  const db = as("creator");
  await assertSucceeds(update(p(db, `${C}/meta`), { name: "Renamed" }));
  await assertSucceeds(set(p(db, `${C}/meta/adminUids/member`), true));
  await assertSucceeds(set(p(db, `${C}/meta/adminUids/member`), null));
  await assertSucceeds(set(p(db, `${C}/players`), { p1: { name: "Pat One" } }));
});
test("1.4: member leaves the cup", async () => {
  await assertSucceeds(set(p(as("member"), `users/member/cups/${CUP}`), null));
});

// ── What an ordinary member can no longer do ────────────────────────────────
test("member can't edit settings or teams", async () => {
  const db = as("member");
  await assertFails(update(p(db, `${C}/meta`), { teams: [] }));
  await assertFails(set(p(db, `${C}/meta/name`), "Hijacked"));
  await assertFails(set(p(db, `${C}/meta/adminPlayers`), ["Me"]));
});
test("member can't make themselves an admin", async () => {
  const db = as("member");
  await assertFails(set(p(db, `${C}/meta/adminUids/member`), true));
  await assertFails(update(p(db, `${C}/meta`), { adminUids: { member: true, admin: true } }));
  await assertFails(update(p(db, `${C}/meta/adminUids`), { member: true }));
});
test("member can't edit players, days or matches", async () => {
  const db = as("member");
  await assertFails(set(p(db, `${C}/players/p1`), { name: "Pat One", hcp: 30 }));
  await assertFails(set(p(db, `${C}/days/0`), { label: "x" }));
  await assertFails(set(p(db, `${C}/matches/m1101`), { player1a: "Me" }));
  await assertFails(set(p(db, `${C}/matches/m1102`), null));
});
test("member can't wipe a whole section", async () => {
  const db = as("member");
  await assertFails(set(p(db, `${C}/scores`), null));
  await assertFails(set(p(db, `${C}/contests`), null));
});
test("an admin can't add admins or change createdBy / inviteCode", async () => {
  const db = as("admin");
  await assertFails(set(p(db, `${C}/meta/adminUids/friend`), true));
  await assertFails(update(p(db, `${C}/meta`), { adminUids: { admin: true, friend: true } }));
  await assertFails(set(p(db, `${C}/meta/createdBy`), "admin"));
  await assertFails(set(p(db, `${C}/meta/inviteCode`), "MINE1234"));
});
test("creator can't change createdBy or inviteCode either", async () => {
  const db = as("creator");
  await assertFails(set(p(db, `${C}/meta/inviteCode`), "NEWCODE9"));
  await assertFails(update(p(db, `${C}/meta`), { createdBy: "someone" }));
});
test("someone who never joined can't write scores; signed-out can only read", async () => {
  await assertFails(set(p(as("stranger"), `${C}/scores/m1101`), score));
  const anon = env.unauthenticatedContext().database();
  await assertSucceeds(get(p(anon, `${C}/meta`)));
  await assertFails(set(p(anon, `${C}/scores/m1101`), score));
});
test("adminUids values must be true", async () => {
  await assertFails(set(p(as("creator"), `${C}/meta/adminUids/x`), "yes"));
});

test("1.5: join saves the typed code; a stale code is refused", async () => {
  const db = as("newbie2");
  await assertSucceeds(set(p(db, `users/newbie2/cups/${CUP}`), { name: "Cup X", inviteCode: CODE }));
  await assertFails(set(p(as("newbie3"), `users/newbie3/cups/${CUP}`), { name: "Cup X", inviteCode: "OLDCODE1" }));
});
