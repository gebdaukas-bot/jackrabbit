import test from "node:test";
import assert from "node:assert/strict";
import { summarizeCup } from "./cupSummary.js";

const cup = meta => ({ meta: { name: "Test", teams: [{ id: "A", name: "A", color: "#C8102E" }, { id: "B", name: "B", color: "#1E4FA8" }], ...meta }, days: [], matches: {}, scores: {} });

test("Home shows the month the cup is played, not when it was created", () => {
  const s = summarizeCup(cup({ startDate: "2027-02-26", createdAt: Date.UTC(2026, 9, 30) }));
  assert.match(s.place || "", /Feb 2027/);
  assert.doesNotMatch(s.place || "", /Oct 2026/);
});

test("no start date, no month", () => {
  const s = summarizeCup(cup({ createdAt: Date.UTC(2026, 9, 30) }));
  assert.doesNotMatch(s.place || "", /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}\b/);
});
