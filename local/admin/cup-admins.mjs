#!/usr/bin/env node
/**
 * Cup setup admins (meta/adminUids): run on your own computer, never deployed.
 *
 * The database rules let a cup's creator and the user ids in meta/adminUids
 * change its setup (settings, players, days, matches); other members can only
 * enter scores, warm-up scores and contests. Only the creator or this script
 * (the service account) can change adminUids.
 *
 *   node local/admin/cup-admins.mjs <cupId>                       list admins
 *   node local/admin/cup-admins.mjs <cupId> add <email|uid>...    dry run
 *   node local/admin/cup-admins.mjs <cupId> remove <email|uid>... dry run
 *   ... add|remove ... --write                                    apply (asks first)
 *
 * Needs GOOGLE_APPLICATION_CREDENTIALS set to the Firebase service account JSON.
 * The person must be a member of the cup (joined it) before they can be added.
 * Writes only cups/<cupId>/meta/adminUids/<uid>; nothing that sends a notification.
 */
import readline from "node:readline/promises";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

const args = process.argv.slice(2).filter(a => a !== "--write");
const WRITE = process.argv.includes("--write");
const [cupId, op, ...who] = args;
if (!cupId || (op && !["add", "remove"].includes(op)) || (op && !who.length)) {
  console.error("Usage: node local/admin/cup-admins.mjs <cupId> [add|remove <email|uid>...] [--write]"); process.exit(1);
}
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error("Set GOOGLE_APPLICATION_CREDENTIALS to the service account JSON file."); process.exit(1); }
const app = initializeApp({ credential: applicationDefault(), databaseURL: "https://cbs-ryder-cup-default-rtdb.firebaseio.com" });
const db = getDatabase(app), auth = getAuth(app);

const meta = (await db.ref(`cups/${cupId}/meta`).get()).val();
if (!meta) { console.error(`No cup ${cupId}.`); process.exit(1); }
const describe = async uid => { try { const u = await auth.getUser(uid); return `${u.displayName || "(no name)"} <${u.email || u.phoneNumber || "no email"}> ${uid}`; } catch { return `(no account) ${uid}`; } };
const current = Object.keys(meta.adminUids || {});
console.log(`${meta.name} (${cupId})`);
console.log(`Creator: ${await describe(meta.createdBy)}`);
console.log(`In-app admin names (adminPlayers): ${(meta.adminPlayers || []).join(", ") || "none"}`);
console.log(`Setup admins (adminUids): ${current.length ? "" : "none"}`);
for (const uid of current) console.log(`  ${await describe(uid)}`);
if (!op) process.exit(0);

const resolve = async x => { try { return x.includes("@") ? await auth.getUserByEmail(x) : await auth.getUser(x); } catch { return null; } };
const changes = [];
for (const x of who) {
  const u = await resolve(x);
  if (!u) { console.error(`  ✗ ${x}: no account found`); continue; }
  const member = (await db.ref(`users/${u.uid}/cups/${cupId}`).get()).exists();
  const has = current.includes(u.uid);
  if (op === "add" && has) { console.log(`  = ${await describe(u.uid)} is already an admin`); continue; }
  if (op === "remove" && !has) { console.log(`  = ${await describe(u.uid)} isn't an admin`); continue; }
  if (op === "add" && !member && u.uid !== meta.createdBy) { console.error(`  ✗ ${await describe(u.uid)} hasn't joined this cup`); continue; }
  changes.push(u.uid);
  console.log(`  ${op === "add" ? "+" : "-"} ${await describe(u.uid)}`);
}
if (!changes.length) { console.log("Nothing to change."); process.exit(0); }
if (!WRITE) { console.log("\nDry run: nothing was written. Add --write to apply."); process.exit(0); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ans = await rl.question(`\nType WRITE to ${op} ${changes.length} admin(s) on ${cupId}: `); rl.close();
if (ans.trim() !== "WRITE") { console.log("Cancelled. Nothing was written."); process.exit(0); }
for (const uid of changes) await db.ref(`cups/${cupId}/meta/adminUids/${uid}`).set(op === "add" ? true : null);
console.log("Done.");
process.exit(0);
