// A one-glance summary of a cup for the Home screen: score, whether anything is
// live, how far through the trip it is, and where/when — enough to tell two
// cups with the same name apart.
import { assembleDays } from "./cupEvents.js";
import { computeMatchStatus, standings } from "./scoring.js";
import { getTeams, matchTeams } from "./teams.js";
import { isLiveState } from "./board.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The cup's last day as "YYYY-MM-DD": the first round date plus one day per
// further day. null when the cup has no date set.
export function lastDayOf(meta, dayCount) {
  if (!meta?.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(meta.startDate)) return null;
  const [y, m, d] = meta.startDate.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + Math.max(0, (dayCount || 1) - 1)));
  return end.toISOString().slice(0, 10);
}

const localDay = now => { const t = new Date(now); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };

export function summarizeCup(cup, now = Date.now()) {
  if (!cup?.meta) return null;
  const teams = getTeams(cup.meta);
  const days = assembleDays(cup.days, cup.matches, cup.scores);
  const { rows, winner } = standings(days, teams);

  let live = 0, done = 0, total = 0, currentDay = -1;
  days.forEach((d, di) => {
    for (const m of d.matches) {
      const { a, b } = matchTeams(teams, m);
      const r = d.rounds?.[m.roundIdx ?? 0] || {};
      const s = computeMatchStatus(m.scores, a.short, b.short, m.startHole || 0, r.totalHoles || 18, r.pointValue ?? 1, r.allowExtraHoles || false, m.extra || []);
      total++;
      if (s.state === "complete" || s.state === "halved") done++;
      else if (isLiveState(s)) { live++; if (currentDay < 0) currentDay = di; }
    }
  });
  // With nothing in progress, "where are we" is the first day with unfinished matches.
  if (currentDay < 0) currentDay = days.findIndex(d => d.matches.some(m => {
    const { a, b } = matchTeams(teams, m);
    const s = computeMatchStatus(m.scores, a.short, b.short, m.startHole || 0, d.rounds?.[m.roundIdx ?? 0]?.totalHoles || 18);
    return s.state !== "complete" && s.state !== "halved";
  }));

  const finished = !!winner || (total > 0 && done === total);
  const started = done > 0 || live > 0;
  const course = days[0]?.rounds?.[0]?.course?.name;
  // The month the cup is played: from its first round date, never from when it
  // was created. No date set, no month.
  const sd = /^\d{4}-\d{2}-\d{2}$/.test(cup.meta.startDate || "") ? cup.meta.startDate.split("-").map(Number) : null;
  const when = sd ? `${MONTHS[sd[1] - 1]} ${sd[0]}` : null;

  // Its dates have passed but it never finished (scores missing, matches never
  // entered): it belongs with the past cups, flagged as unfinished.
  const lastDay = lastDayOf(cup.meta, days.length);
  const unfinished = !finished && !!lastDay && localDay(now) > lastDay;

  let status;
  if (unfinished) status = "Unfinished";
  else if (cup.meta.eventType === "live_match") status = finished ? "Final" : started ? "In progress" : "Not started";
  else if (finished) status = winner ? `${winner.name} won` : "Final";
  else if (!started) status = days.length ? `${days.length} day${days.length === 1 ? "" : "s"} · not started` : "Not started";
  else status = `Day ${currentDay + 1} of ${days.length}${days[currentDay]?.label ? ` · ${days[currentDay].label.split(/\s+[—-]\s+/)[0]}` : ""}`;

  return {
    logoUrl: cup.meta.logoUrl || null,
    rows, // standings, best first: { team, actual, proj }
    teams, live, finished, started, status, unfinished,
    past: finished || unfinished,
    place: [course && course !== "TBD" ? course : null, when].filter(Boolean).join(" · "),
  };
}
