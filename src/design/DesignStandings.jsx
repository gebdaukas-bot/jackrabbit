import { Fragment, useState } from "react";
import { contrastText, teamOutline } from "../utils/color";
import { computeMatchStatus } from "../utils/scoring";
import DesignRow from "./DesignRow";
import { STYLES } from "./tokens";
import Icon, { DormieMark } from "../components/Icon";

const half = n => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));
const LIVE = ["live", "gap", "extra"];

// Standings in one of the trial styles. Everything it shows and does comes from
// CupView (`x`); this only decides how it looks. Mobile: header, scoreboard, day
// tabs, your match, filters, the list, a bottom tab bar. Desktop: the scoreboard
// full width on top and one centered list about 720px wide.
export default function DesignStandings({ t, x }) {
  const c = t.c, S = t.size, M = t.margin, R = t.radius;
  const [acct, setAcct] = useState(false);
  const [info, setInfo] = useState(false);
  const day = x.boardDay;
  const body = { fontFamily: t.text, color: c.text, fontVariantNumeric: "tabular-nums" };
  const small = { fontFamily: t.text, fontSize: S.s, color: c.muted };

  // ── header
  const header = (
    <header style={{ position: "sticky", top: "env(safe-area-inset-top)", zIndex: 100, background: c.header, color: c.headerInk, borderBottom: t.list === "ruled" ? `1px solid ${c.divider}` : "none" }}>
      <div className="ds-wide" style={{ display: "flex", alignItems: "center", gap: 8, height: 48, padding: `0 8px 0 0` }}>
        <button onClick={x.goHome} aria-label="All cups" style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", color: c.headerInk, fontSize: S.l, cursor: "pointer" }}>‹</button>
        {x.meta.logoUrl ? <img src={x.meta.logoUrl} alt="" style={{ width: 24, height: 24, objectFit: "contain" }} /> : <DormieMark size={24} />}
        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{ fontFamily: t.title, fontSize: S.m, fontWeight: t.id === "b" ? 700 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.meta.name}</span>
          {x.liveCount > 0 && <span style={{ fontFamily: t.text, fontSize: S.s, color: t.id === "b" ? c.headerInk : c.live, opacity: t.id === "b" ? 0.85 : 1, whiteSpace: "nowrap" }}>● {x.liveCount} live</span>}
        </div>
        <button onClick={() => setAcct(o => !o)} aria-label={`${x.currentPlayer}: account menu`} aria-expanded={acct} style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", padding: 0, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ width: 32, height: 32, borderRadius: R ? 16 : 0, background: x.playerTeamFill, color: contrastText(x.playerTeamFill), boxShadow: teamOutline(x.playerTeamFill, t.theme), display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: t.text, fontSize: S.s, fontWeight: 700 }}>{x.initials}</span>
        </button>
      </div>
      {/* Desktop: the sections as tabs under the header (phones use the bottom bar). */}
      <div className="tabs-top" style={{ justifyContent: "center", gap: 8, background: c.header }}>
        {x.navTabs.map(([key, label]) => (
          <button key={key} onClick={() => x.setTab(key)} aria-current={x.tab === key ? "page" : undefined}
            style={{ minHeight: 44, padding: "0 16px", background: "none", border: "none", borderBottom: `2px solid ${x.tab === key ? c.headerInk : "transparent"}`, color: c.headerInk, opacity: x.tab === key ? 1 : 0.7, fontFamily: t.text, fontSize: S.m, fontWeight: x.tab === key ? 700 : 500, cursor: "pointer" }}>{label}</button>
        ))}
      </div>
      {acct && (
        <div onClick={() => setAcct(false)} style={{ position: "fixed", inset: 0, zIndex: 290 }}>
          <div onClick={e => e.stopPropagation()} role="menu" style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 48px)", right: "max(8px, calc((100vw - 1200px) / 2 + 8px))", minWidth: 240, background: c.surface, color: c.text, borderRadius: R, boxShadow: "0 8px 24px #0006", overflow: "hidden", ...body }}>
            <div style={{ ...small, padding: "8px 16px" }}>Signed in as <b style={{ color: c.text }}>{x.currentPlayer}</b></div>
            {x.menu.map((it, i) => (
              <button key={i} role="menuitem" onClick={() => { setAcct(false); it.on(); }} style={{ display: "block", width: "100%", minHeight: 48, padding: `0 ${M}px`, textAlign: "left", background: "none", border: "none", borderTop: `1px solid ${c.divider}`, color: c.text, fontFamily: t.text, fontSize: S.m, cursor: "pointer" }}>{it.label}</button>
            ))}
          </div>
        </div>
      )}
    </header>
  );

  // ── scoreboard (full width)
  const tilesGap = t.list === "cards" ? 8 : t.list === "blocks" ? 2 : 1;
  const scoreboard = x.twoTeam ? (() => {
    const [a, b] = x.teams, pa = x.ptsOf(a.id), pb = x.ptsOf(b.id);
    const sideBlock = (tm, p, right) => (
      <div style={{ flex: 1, minWidth: 0, background: tm.color, boxShadow: teamOutline(tm.color, t.theme), color: contrastText(tm.color), padding: "8px 16px", display: "flex", flexDirection: "column", alignItems: right ? "flex-end" : "flex-start", justifyContent: "center", borderRadius: R }}>
        <span style={{ fontFamily: t.text, fontSize: S.s, fontWeight: 600, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tm.name}</span>
        <span key={p.actual} style={{ fontFamily: t.display, fontSize: S.xl, fontWeight: t.weight.score, lineHeight: 1, animation: "pop .45s ease-out" }}>{half(p.actual)}</span>
      </div>
    );
    return (
      <div style={{ display: "flex", gap: tilesGap, minHeight: 80, padding: t.list === "cards" ? `8px ${M}px 0` : 0 }}>
        {sideBlock(a, pa, false)}
        <div style={{ width: 96, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, background: t.list === "cards" ? "transparent" : c.surface, ...body }}>
          {x.winner ? <span style={{ ...small, color: c.text, fontWeight: 600 }}>Final</span> : <>
            <span style={small}>{half(x.winTarget)} to win</span>
            <span style={{ fontFamily: t.display, fontSize: S.m, fontWeight: 600 }}>{half(pa.proj)}–{half(pb.proj)}</span>
            <span style={small}>projected</span>
          </>}
        </div>
        {sideBlock(b, pb, true)}
      </div>
    );
  })() : (() => {
    const rows = x.anyScore ? x.teamRows : x.teams.map(tm => x.teamRows.find(r => r.team.id === tm.id));
    const top = Math.max(...x.teamRows.map(r => r.actual));
    return (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${rows.length}, 1fr)`, gap: tilesGap, padding: t.list === "cards" ? `8px ${M}px 0` : 0 }}>
        {rows.map(r => {
          const g = x.gaps[r.team.id], ink = contrastText(r.team.color);
          return (
            <div key={r.team.id} style={{ minWidth: 0, minHeight: 80, background: r.team.color, color: ink, boxShadow: teamOutline(r.team.color, t.theme), borderRadius: R, padding: "8px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <span style={{ fontFamily: t.text, fontSize: S.s, fontWeight: 600, lineHeight: 1.15, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{r.team.name}</span>
              <span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 4 }}>
                <span key={r.actual} className="ds-tile-pts" style={{ fontFamily: t.display, fontWeight: t.weight.score, lineHeight: 1, animation: "pop .45s ease-out" }}>{half(r.actual)}</span>
                {x.anyScore && !g?.clinched && r.actual < top && <span style={{ fontFamily: t.text, fontSize: S.s, opacity: 0.85 }}>−{half(top - r.actual)}</span>}
              </span>
              {x.anyScore && g?.clinched && <span style={{ fontFamily: t.text, fontSize: S.s, fontWeight: 700 }}>Clinched</span>}
            </div>
          );
        })}
      </div>
    );
  })();

  // ── the day's matches: live, upcoming by tee time, final; singles pairs together
  const mineAll = (day?.matches || []).filter(m => [m.player1a, m.player1b, m.player2a, m.player2b].includes(x.currentPlayer)).sort((p, q) => x.teeMinutes(p.teeTime) - x.teeMinutes(q.teeTime));
  const stOf = m => { const r = day.rounds?.[m.roundIdx ?? 0] || {}; return computeMatchStatus(m.scores, "A", "B", m.startHole || 0, r.totalHoles || 18).state; };
  const mine = mineAll.find(m => LIVE.includes(stOf(m))) || mineAll.find(m => stOf(m) === "pending") || mineAll[mineAll.length - 1];
  const showScore = mine && (x.boardDayIdx === x.autoDayIdx || LIVE.includes(stOf(mine))) && x.canEdit(x.boardDayIdx, mine.id);
  const shown = day ? x.filterDay(day) : null;
  const rounds = day?.rounds || [];
  const multiRound = rounds.length > 1;
  const formats = [...new Set(rounds.map(r => r.format).filter(Boolean))];
  const points = [...new Set(rounds.map(r => r.pointValue ?? 1))];
  const shortFormat = f => (f || "").replace(/^\dv\d\s+/i, "");
  const shortCourse = co => co?.name ? `${co.name.replace(/\s*[-–]\s*.*$/, "").replace(/\s+(golf club|golf links|country club|golf course|golf resort|resort)$/i, "")}${co.teeName ? ` (${co.teeName.replace(/\s*\((m|w|men|women)\)\s*$/i, "").replace(/\s*tees?$/i, "")})` : ""}` : null;
  const pts = v => `${half(v)} pt${v === 1 ? "" : "s"}`;
  const infoLine = [formats.length === 1 ? shortFormat(formats[0]) : null, points.length === 1 ? pts(points[0]) : null, !multiRound ? shortCourse(rounds[0]?.course) : null].filter(Boolean).join(" · ");

  const rank = m => (LIVE.includes(stOf(m)) ? 0 : stOf(m) === "pending" ? 1 : 2);
  const ordered = ri => {
    const inRound = (shown?.matches || []).filter(m => (m.roundIdx ?? 0) === ri);
    const seen = new Set(), groups = [];
    for (const m of [...inRound].sort((p, q) => p.id - q.id)) {
      if (seen.has(m.id)) continue;
      const mate = m.companionId ? inRound.find(y => y.id === m.companionId) : null;
      const g = mate ? [m, mate].sort((p, q) => p.id - q.id) : [m];
      g.forEach(y => seen.add(y.id)); groups.push(g);
    }
    return groups.sort((g1, g2) => Math.min(...g1.map(rank)) - Math.min(...g2.map(rank)) || x.teeMinutes(g1[0].teeTime) - x.teeMinutes(g2[0].teeTime) || g1[0].id - g2[0].id);
  };

  const listWrap = t.list === "cards" ? { display: "flex", flexDirection: "column", gap: 8 } : t.list === "blocks" ? { display: "flex", flexDirection: "column", gap: t.rowGap } : { borderTop: `1px solid ${c.divider}`, borderBottom: `1px solid ${c.divider}` };
  const chip = (key, label) => {
    const on = x.boardFilter === key;
    const look = t.id === "b"
      ? { borderBottom: `2px solid ${on ? c.text : "transparent"}`, color: on ? c.text : c.muted, padding: "0 4px", height: 32 }
      : t.id === "a"
        ? { background: on ? c.text : c.surface, color: on ? c.bg : c.text, padding: "0 16px", height: 32 }
        : { background: on ? c.text : c.surface, color: on ? c.bg : c.text, padding: "0 16px", height: 32, borderRadius: 16 };
    return (
      <button key={key} onClick={() => x.setBoardFilter(key)} aria-pressed={on} style={{ minHeight: 44, background: "none", border: "none", padding: "0 4px 0 0", cursor: "pointer" }}>
        <span style={{ display: "inline-flex", alignItems: "center", fontFamily: t.text, fontSize: S.s, fontWeight: 600, whiteSpace: "nowrap", ...look }}>{label}</span>
      </button>
    );
  };
  const teamSel = (() => {
    if (x.twoTeam) return null;
    const order = x.anyScore ? x.teamRows.map(r => r.team) : x.teams;
    const sel = order.find(tm => tm.id === x.boardFilter);
    return (
      <label style={{ position: "relative", minHeight: 44, display: "inline-flex", alignItems: "center", cursor: "pointer" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, height: 32, padding: t.id === "b" ? "0 4px" : "0 16px", borderRadius: t.id === "c" ? 16 : 0, background: t.id === "b" ? "none" : sel ? c.text : c.surface, color: t.id === "b" ? (sel ? c.text : c.muted) : sel ? c.bg : c.text, borderBottom: t.id === "b" ? `2px solid ${sel ? c.text : "transparent"}` : "none", fontFamily: t.text, fontSize: S.s, fontWeight: 600, whiteSpace: "nowrap" }}>
          {sel ? sel.name : "Team"} <span aria-hidden>▾</span>
        </span>
        <select value={sel ? sel.id : ""} onChange={e => x.setBoardFilter(e.target.value || "all")} aria-label="Show one team's matches" style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}>
          <option value="">All teams</option>
          {order.map(tm => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
        </select>
      </label>
    );
  })();

  const dayTabs = x.days.length > 1 && (
    <div role="tablist" style={{ display: "flex", gap: t.id === "c" ? 0 : 0, background: t.id === "c" ? c.surface : "transparent", borderRadius: t.id === "c" ? 10 : 0, padding: t.id === "c" ? 2 : 0, borderBottom: t.id === "c" ? "none" : `1px solid ${c.divider}` }}>
      {x.days.map((d, i) => {
        const on = x.boardDayIdx === i;
        return (
          <button key={i} role="tab" aria-selected={on} onClick={() => x.setBoardDayOverride(i)}
            style={{ flex: 1, minHeight: 44, border: "none", cursor: "pointer", fontFamily: t.text, fontSize: S.m, fontWeight: on ? 700 : 500,
              background: t.id === "c" ? (on ? c.bg : "transparent") : t.id === "a" && on ? c.surface : "none",
              borderRadius: t.id === "c" ? 8 : 0, color: on ? c.text : c.muted,
              borderBottom: t.id === "c" ? "none" : `${t.id === "a" ? 3 : 2}px solid ${on ? c.text : "transparent"}`, marginBottom: t.id === "c" ? 0 : -1 }}>
            {x.dayName(d.label) || `Day ${i + 1}`}
          </button>
        );
      })}
    </div>
  );

  const nav = (
    <nav className="tabs-bottom" aria-label="Cup sections" style={{ position: "fixed", left: 0, right: 0, bottom: 0, maxWidth: 1200, margin: "0 auto", zIndex: 150, background: c.tab, borderTop: `1px solid ${c.divider}`, paddingBottom: "env(safe-area-inset-bottom)" }}>
      {x.navTabs.map(([key, label, icon]) => {
        const on = x.tab === key;
        return (
          <button key={key} onClick={() => { x.setTab(key); window.scrollTo({ top: 0 }); }} aria-current={on ? "page" : undefined}
            style={{ flex: 1, minHeight: 56, background: "none", border: "none", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: on ? c.text : c.muted, fontFamily: t.text, fontSize: S.s, fontWeight: on ? 700 : 500 }}>
            <Icon name={icon} size={20} strokeWidth={on ? 2.4 : 1.8} />{label}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className={`ds ds-${t.id}`} style={{ minHeight: "var(--page-h)", background: c.bg, "--ds-l": `${S.l}px`, "--ds-xl": `${S.xl}px`, ...body }}>
      {header}
      <div className="ds-board">{scoreboard}</div>
      <main className="ds-col" style={{ padding: `8px ${M}px calc(96px + env(safe-area-inset-bottom))` }}>
        {dayTabs}
        {/* Your match: the only outlined thing on the screen. */}
        {mine && (
          <section style={{ marginTop: 16 }}>
            <div style={{ ...small, color: c.text, fontWeight: 600, marginBottom: 8 }}>Your match{mineAll.length > 1 ? ` · ${mineAll.indexOf(mine) + 1} of ${mineAll.length}` : ""}</div>
            <div data-pinned style={{ outline: `2px solid ${c.gold}`, outlineOffset: 0, borderRadius: R, overflow: "hidden", background: c.surface }}>
              <DesignRow t={{ ...t, list: "blocks" }} match={mine} teams={x.teams} round={day.rounds?.[mine.roundIdx ?? 0]} onOpen={() => x.toggle(`p${mine.id}`)} />
              {x.expanded === `p${mine.id}` && x.detail(day, x.boardDayIdx, mine)}
              {showScore && <button onClick={() => x.openForScoring(x.boardDayIdx, mine.id)} style={{ display: "block", width: "100%", minHeight: 48, background: c.gold, color: c.onGold, border: "none", fontFamily: t.text, fontSize: S.m, fontWeight: 700, cursor: "pointer" }}>Score this match</button>}
            </div>
          </section>
        )}
        {day?.matches?.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 0, marginTop: 16, flexWrap: "wrap" }}>
            {chip("all", "All")}
            {chip("live", `Live${x.liveOnDay(day) ? ` ${x.liveOnDay(day)}` : ""}`)}
            {teamSel}
          </div>
        )}
        {infoLine && (
          <button onClick={() => setInfo(o => !o)} aria-expanded={info} style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: "8px 0", minHeight: 32, cursor: "pointer", ...small }}>
            {infoLine} <span aria-hidden>{info ? "▴" : "▾"}</span>
            {info && <span style={{ display: "block", marginTop: 4, color: c.text, lineHeight: 1.5 }}>
              {rounds.map((r, i) => <span key={i} style={{ display: "block" }}>{multiRound ? `Round ${i + 1}: ` : ""}{r.format || "Match play"} · {half(r.pointValue ?? 1)} point{(r.pointValue ?? 1) === 1 ? "" : "s"} per match{r.course?.name ? ` · ${r.course.name}${r.course.teeName ? `, ${r.course.teeName} tees` : ""}` : ""}{r.course?.rating ? ` · ${r.course.rating}/${r.course.slope}` : ""}</span>)}
            </span>}
          </button>
        )}
        {rounds.map((r, ri) => {
          const groups = ordered(ri);
          if (!groups.length) return null;
          const flat = groups.flat();
          return (
            <section key={ri} style={{ marginTop: 8 }}>
              {multiRound && <div style={{ ...small, color: c.text, fontWeight: 600, margin: "8px 0" }}>{[formats.length > 1 ? shortFormat(r.format) : `Round ${ri + 1}`, points.length > 1 ? pts(r.pointValue ?? 1) : null, shortCourse(r.course)].filter(Boolean).join(" · ")}</div>}
              <div style={listWrap}>
                {groups.map((g, gi) => (
                  <div key={gi} style={t.list === "cards" && g.length > 1 ? { display: "flex", flexDirection: "column", gap: 2 } : { display: "contents" }}>
                    {g.map((m, i) => (
                      <Fragment key={m.id}>
                        <DesignRow t={t} match={m} teams={x.teams} round={r} onOpen={() => x.toggle(m.id)}
                          hideTee={i > 0 && g[i - 1].teeTime === m.teeTime} inGroup={i < g.length - 1} last={m === flat[flat.length - 1]} />
                        {x.expanded === m.id && <div style={{ background: c.surface, borderRadius: R }}>{x.detail(day, x.boardDayIdx, m)}</div>}
                      </Fragment>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {shown && shown.matches.length === 0 && x.boardFilter !== "all" && <div style={{ ...small, textAlign: "center", padding: 16 }}>{x.boardFilter === "live" ? "No matches are live right now." : "No matches for this team today."}</div>}
        {day?.matches?.length > 0 && <div style={{ ...small, textAlign: "right", marginTop: 8 }}>(4) = strokes received · tap a match for hole by hole</div>}
      </main>
      {nav}
      <StyleSwitcher t={t} x={x} />
    </div>
  );
}

// Temporary: flip between the trial styles (and back to today's look).
export function StyleSwitcher({ t, x }) {
  const c = t?.c;
  return (
    <div style={{ position: "fixed", right: 8, bottom: "calc(64px + env(safe-area-inset-bottom))", zIndex: 160, display: "flex", gap: 2, padding: 2, background: c ? c.text : "#111", borderRadius: 18, boxShadow: "0 4px 16px #0006", fontFamily: t?.text, fontSize: 13 }}>
      {[...Object.keys(STYLES), null].map(id => {
        const on = (t?.id || null) === id;
        return (
          <button key={id || "off"} onClick={() => x.setStyleId(id)} aria-pressed={on} title={id ? STYLES[id].name : "Today's look"}
            style={{ minWidth: 40, minHeight: 36, borderRadius: 16, border: "none", cursor: "pointer", background: on ? (c ? c.bg : "#fff") : "transparent", color: on ? (c ? c.text : "#111") : (c ? c.bg : "#fff"), fontWeight: 700 }}>
            {id ? id.toUpperCase() : "Off"}
          </button>
        );
      })}
    </div>
  );
}
