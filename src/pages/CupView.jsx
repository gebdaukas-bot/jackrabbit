import { Fragment, useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { db, ref, onValue, set, update } from "../firebase";
import { computeMatchStatus, standings, fmtPts, courseHcp, playingHcp, strokesOffLow, matchStrokes, SHAMBLE_ALLOWANCE, sentenceLabel } from "../utils/scoring";
import { teamInk, getTeams, cupSidesFor, matchTeams, teamsToMeta, autoShort, MAX_TEAMS, TEAM_IDS, DEFAULT_TEAM_COLORS, DEFAULT_TEAM_NAMES } from "../utils/teams";
import { contrastText, teamOutline } from "../utils/color";
import HoleEntry from "../components/HoleEntry";
import GroupHoleEntry from "../components/GroupHoleEntry";
import HoleByHoleTable from "../components/HoleByHoleTable";
import CourseSearch from "../components/CourseSearch";
import { isWarmup, warmupKey, WarmupRound, WarmupEntry } from "../components/Warmup";
import { joinCup } from "../utils/joinCup";
import { pushSupported, pushPref, pushAllPref, enablePush, disablePush, refreshPush, notifyCup } from "../utils/push";
import { courseFromTee } from "../utils/courseLookup";
import LiveBackground from "../components/LiveBackground";
import TeamChip from "../components/TeamChip";
import ContestPrompt, { ContestHeadsUp } from "../components/ContestPrompt";
import { CONTEST_LABEL, contestKey, contestsOnHole, fmtFeet } from "../utils/contests";
import Icon, { DormieMark } from "../components/Icon";
import CopyField from "../components/CopyField";
import ScoreShape from "../components/ScoreShape";
import MatchRow, { shortName, clockTime, fmtStrokes, Swatch, HoleStrip } from "../components/MatchRow";
import { countLive, leaderGaps, rankPlayers } from "../utils/board";
import { bestBallWording } from "../utils/labels";
import ReportProblem from "../components/ReportProblem";
import { courseLabel, BUILT_IN_COURSES } from "../utils/courses";
import confetti from "canvas-confetti";

// Minutes after midnight for sorting tee times: "11:10", "1:03 PM", "7:30am".
// Blank (TBD) sorts last.
function teeMinutes(t) {
  const m = /(\d{1,2}):(\d{2})\s*([ap])?/i.exec(t || "");
  if (!m) return Infinity;
  const h = Number(m[1]) % (m[3] ? 12 : 24) + (/p/i.test(m[3] || "") ? 12 : 0);
  return h * 60 + Number(m[2]);
}
import { QRCodeSVG } from "qrcode.react";


function findPlayerMatch(days, playerName, preferDayIdx = null) {
  const order = preferDayIdx !== null
    ? [preferDayIdx, ...days.map((_,i)=>i).filter(i=>i!==preferDayIdx)]
    : days.map((_,i)=>i);
  for (const di of order) {
    for (const m of days[di]?.matches || []) {
      if ([m.player1a,m.player1b,m.player2a,m.player2b].includes(playerName))
        return { dayIdx:di, matchId:m.id };
    }
  }
  return null;
}

// A day's name without whatever was added after a dash: "Friday — Fourballs" → "Friday".
// "Geb Daukas" → "GD".
function initialsOf(name) {
  const p = (name || "").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}

function dayName(label) {
  return (label || "").split(/\s+[—–-]\s+/)[0];
}

function fmt(n) {
  if (n===undefined||n===null) return "0";
  return n%1===0?String(n):n.toFixed(1);
}

// What an organiser still has to do before the cup is ready to play, at the
// top of Admin. Each row opens the section that fixes it.
function SetupChecklist({ days, teams, cupPlayers, meta, onOpen }) {
  const { CARD, CARD2, BORDER, MUTED, TEXT } = useTheme();
  const [open, setOpen] = useState(false);
  const rounds = days.flatMap(d => (d.rounds || []).filter(r => !isWarmup(r)));
  const matches = days.flatMap(d => d.matches);
  const named = teams.every((t, i) => t.name && t.name !== DEFAULT_TEAM_NAMES[i]);
  const perTeam = teams.map(t => cupPlayers.filter(p => p.team === t.id).length);
  const withCourse = rounds.filter(r => (r.course?.par || []).length >= 9 && r.course?.name).length;
  const paired = matches.filter(m => m.player1a && m.player2a && (!("player1b" in m) || m.player1b !== "" ) && (!("player2b" in m) || m.player2b !== "")).length;
  const timed = matches.filter(m => m.teeTime).length;
  const pts = [...new Set(rounds.map(r => `${r.format || "Match"} ${fmt(r.pointValue ?? 1)} pt${(r.pointValue ?? 1) === 1 ? "" : "s"}`))].join(" · ");
  const items = [
    { done: named, label: "Name the teams", detail: named ? teams.map(t => t.name).join(" vs ") : "Still using the default names, below" },
    { done: perTeam.every(n => n > 0), label: "Add players & handicaps", detail: `${cupPlayers.length} player${cupPlayers.length === 1 ? "" : "s"}`, key: "players" },
    { done: rounds.length > 0 && withCourse === rounds.length, label: "Pick courses & tees", detail: `${withCourse} of ${rounds.length} rounds have a course`, key: "courses" },
    { done: true, label: "Check point values", detail: pts || "Set per round", key: "rounds" },
    { done: matches.length > 0 && paired === matches.length, label: "Set the matchups", detail: matches.length ? `${paired} of ${matches.length} matches have players` : "No matches yet", key: "matchups" },
    { done: matches.length > 0 && timed === matches.length, label: "Add tee times", detail: `${timed} of ${matches.length} matches`, key: "matchups" },
    { done: !!meta.startDate, label: "Set the first round date", detail: meta.startDate || "So the right day shows automatically, below" },
  ];
  const doneCount = items.filter(i => i.done).length;
  const allDone = doneCount === items.length;
  if (allDone && !open) return (
    <button onClick={() => setOpen(true)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, background: CARD, borderRadius:2, padding: "12px 16px", marginBottom: 12, cursor: "pointer", color: TEXT, fontSize: 12, fontWeight: 700 }}>
      <span style={{ color: "var(--live)", display: "inline-flex" }}><Icon name="check" size={16} /></span> Setup complete <span style={{ marginLeft: "auto", color: MUTED, fontWeight: 400 }}>Review</span>
    </button>
  );
  return (
    <div style={{ background: CARD, borderRadius:2, padding: 16, marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: MUTED, flex: 1 }}>Setup checklist</div>
        <div style={{ fontSize: 12, color: allDone ? "var(--live)" : "var(--accent)", fontWeight:700 }}>{doneCount}/{items.length}</div>
        {allDone && <button onClick={() => setOpen(false)} style={{ marginLeft: 10, background: "none", border: "none", color: MUTED, fontSize: 12, cursor: "pointer" }}>Hide</button>}
      </div>
      <div style={{ height: 4, background: CARD2, borderRadius: 2, marginBottom: 10, overflow: "hidden" }}>
        <div style={{ width: `${(doneCount / items.length) * 100}%`, height: "100%", background: allDone ? "var(--live)" : "var(--accent)" }} />
      </div>
      {items.map((it, i) => (
        <div key={i} onClick={it.key ? () => onOpen(it.key) : undefined}
          style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: i ? `1px solid ${BORDER}` : "none", cursor: it.key ? "pointer" : "default" }}>
          <div style={{ width: 20, height: 20, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight:700,
            background: it.done ? "color-mix(in srgb, var(--live) 13%, transparent)" : "none", border: `1.5px solid ${it.done ? "var(--live)" : MUTED}`, color: "var(--live)" }}>{it.done ? <Icon name="check" size={12} strokeWidth={3} /> : ""}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: it.done ? MUTED : TEXT }}>{it.label}</div>
            <div style={{ fontSize: 12, color: MUTED, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.detail}</div>
          </div>
          {it.key && <div style={{ color: MUTED, fontSize: 16 }}>›</div>}
        </div>
      ))}
    </div>
  );
}






// A short course name for headings: "Cedar Ridge Golf Club - Blue Tees" → "Cedar Ridge".
// A course name for a round heading. "Resort - Course" names the specific course
// after the dash ("Sea Pines Resort - Atlantic Dunes" → "Atlantic Dunes"); then
// a trailing "Golf Club" and the like is dropped.
function courseShort(c) {
  const name = (c?.name || "").trim();
  const parts = name.split(/\s+[-–]\s+/);
  const pick = parts.length > 1 && parts[parts.length - 1] ? parts[parts.length - 1] : parts[0];
  return pick.replace(/\s+(golf club|golf links|country club|golf course|golf resort|resort)$/i, "").trim();
}
function teeLabel(c) {
  const t = (c?.teeName || c?.selectedTee?.name || "").replace(/\s*\((m|w|men|women)\)\s*$/i, "").replace(/\s*tees?$/i, "").trim();
  return t ? `${t} tees` : null;
}
const formatShort = f => (f || "").replace(/^\dv\d\s+/i, "");

// One day's board: each round as a centered two-line heading and one rounded
// card of matches. Rounds with live matches come first; within a round, live,
// then upcoming by tee time, then final, with the two singles of a group kept
// together. Tapping a match opens its hole-by-hole card under it.
function DayBlock({ day, dayIdx, contests = {}, teams, onOpen, warmupScores, teamColorOf, canScoreWarmup, onOpenWarmup, expandedId = null, renderDetail }) {
  const { TEXT, MUTED, CARD } = useTheme();
  const rounds = day.rounds || [{ format: day.format, course: day.course }];
  const multiRound = rounds.filter(r => !isWarmup(r)).length > 1;
  const stateOf = m => { const r = rounds[m.roundIdx ?? 0] || {}; return computeMatchStatus(m.scores, "A", "B", m.startHole || 0, r.totalHoles || 18).state; };
  const rank = m => (["live", "gap", "extra"].includes(stateOf(m)) ? 0 : stateOf(m) === "pending" ? 1 : 2);
  const order = rounds.map((r, ri) => ri).sort((x, y) => {
    const live = ri => day.matches.some(m => (m.roundIdx ?? 0) === ri && rank(m) === 0) ? 0 : 1;
    return live(x) - live(y) || x - y;
  });

  return (
    <section style={{ marginBottom: 16 }}>
      {order.map(ri => {
        const round = rounds[ri];
        if (isWarmup(round)) return (
          <div key={ri} style={{ marginBottom: 16, borderRadius:2, overflow: "hidden", background: CARD }}>
            <WarmupRound round={round} scores={warmupScores?.[round.id]} teamColorOf={teamColorOf} canScore={canScoreWarmup} onOpen={gi => onOpenWarmup(ri, gi)} />
          </div>
        );
        const inRound = day.matches.filter(m => (m.roundIdx ?? 0) === ri);
        if (!inRound.length) return null;
        const seen = new Set(), groups = [];
        for (const m of [...inRound].sort((p, q) => p.id - q.id)) {
          if (seen.has(m.id)) continue;
          const mate = m.companionId ? inRound.find(x => x.id === m.companionId) : null;
          const g = mate ? [m, mate].sort((p, q) => p.id - q.id) : [m];
          g.forEach(x => seen.add(x.id)); groups.push(g);
        }
        groups.sort((g1, g2) => Math.min(...g1.map(rank)) - Math.min(...g2.map(rank)) || teeMinutes(g1[0].teeTime) - teeMinutes(g2[0].teeTime) || g1[0].id - g2[0].id);
        const list = groups.flat();
        const pv = round.pointValue ?? 1;
        const line1 = [multiRound ? `Round ${ri + 1}` : null, courseShort(round.course) || null].filter(Boolean).join(" · ");
        const line2 = [formatShort(round.format), teeLabel(round.course), `${fmtPts(pv)} point${pv === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
        const leaders = ["ld", "ctp"].filter(t => round.contests?.[t] != null).map(t => ({ t, hole: round.contests[t] + 1, c: contests[contestKey(dayIdx, ri, t)] }));
        return (
          <div key={ri} style={{ marginBottom: 16 }}>
            <div style={{ textAlign: "center", margin: "4px 0 8px" }}>
              {line1 && <h3 className="serif" style={{ fontSize: 19, color: "var(--round-gold)", margin: 0 }}>{line1}</h3>}
              <div style={{ fontSize: 13, color: "var(--round-gold-sub)", marginTop: 2 }}>{line2}</div>
            </div>
            {/* Rows run edge to edge with 1px lines, no card. */}
            <div style={{ margin: "0 -12px", borderTop: "1px solid var(--divider)", borderBottom: "1px solid var(--divider)" }}>
              {list.map((m, i) => {
                const g = groups.find(x => x.includes(m));
                return (
                  <Fragment key={m.id}>
                    <MatchRow match={m} teams={teams} onOpen={onOpen} round={round} divider={i < list.length - 1 || expandedId === m.id}
                      hideTee={g.indexOf(m) > 0 && g[0].teeTime === m.teeTime} />
                    {expandedId === m.id && renderDetail && <div style={{ borderBottom: i < list.length - 1 ? "1px solid var(--divider)" : "none" }}>{renderDetail(m)}</div>}
                  </Fragment>
                );
              })}
            </div>
            {/* Longest drive and closest to the pin for this round: who holds each. */}
            {leaders.length > 0 && (
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                {leaders.map(({ t, hole, c }) => {
                  const team = c && teams.find(x => x.id === c.team);
                  return (
                    <div key={t} style={{ flex: 1, minWidth: 0, padding: "8px 10px", border: "1px solid var(--divider)", borderRadius: 2 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                        <Icon name={t === "ld" ? "drive" : "pin"} size={14} />
                        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t === "ld" ? "Longest drive" : "Closest to pin"} · {hole}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, fontSize: 14, fontWeight: c ? 600 : 400, color: c ? TEXT : MUTED, minWidth: 0 }}>
                        {team && <Swatch color={team.fill} size={10} />}
                        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{c ? c.name : "Up for grabs"}</span>
                        {c && t === "ctp" && <span style={{ marginLeft: "auto", paddingLeft: 6, fontWeight: 500, whiteSpace: "nowrap" }}>{fmtFeet(c.inches)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {day.matches.length > 0 && <div style={{ fontSize: 12, color: MUTED, textAlign: "center" }}>(4) = strokes received · tap a match for hole by hole</div>}
    </section>
  );
}

// ── Admin sub-editors ─────────────────────────────────────────────────────────

function AdminHeader({ title, onBack, onSave, saving }) {
  const { BORDER, MUTED, TEXT } = useTheme();
  return (
    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,paddingBottom:12,borderBottom:`1px solid ${BORDER}`}}>
      <button onClick={onBack} style={{background:"none",border:`1px solid ${BORDER}`,borderRadius:2,padding:"5px 10px",color:MUTED,fontSize:12,cursor:"pointer",flexShrink:0}}>← Back</button>
      <div style={{fontSize:14,fontWeight:700,color:TEXT,flex:1}}>{title}</div>
      {onSave&&<button onClick={onSave} disabled={saving} style={{padding:"8px 16px",background:"var(--primary)",border:"none",borderRadius:2,color:"var(--on-primary)",fontWeight:700,fontSize:12,cursor:saving?"wait":"pointer",flexShrink:0}}>{saving?"Saving…":"Save"}</button>}
    </div>
  );
}

function AdminPlayers({ initPlayers, teams, onSave, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [players, setPlayers] = useState(initPlayers.map(p=>({...p})));
  // Tapping a player's team chip moves them to the next team in the cup, so this
  // works the same whether the cup has two teams or four.
  const teamOf = id => teams.find(t=>t.id===id) || teams[0];
  const nextTeam = id => teams[(teams.findIndex(t=>t.id===id)+1+teams.length)%teams.length]?.id || teams[0].id;
  const [saving, setSaving] = useState(false);
  const fmtH = v => { const n = Number(v) || 0; return n < 0 ? `+${Math.abs(n).toFixed(1)}` : n.toFixed(1); };
  const adj = (i, d) => setPlayers(ps=>ps.map((p,j)=>j===i?{...p,hcp:Math.round(Math.min(36,Math.max(-10,p.hcp+d))*10)/10}:p));
  const handleSave = async () => { setSaving(true); await onSave(players); setSaving(false); onBack(); };
  return (
    <div>
      <AdminHeader title="Players & handicaps" onBack={onBack} onSave={handleSave} saving={saving}/>
      {players.map((p,i)=>(
        <div key={i} style={{display:"flex",alignItems:"center",gap:6,padding:"8px 0",borderBottom:`1px solid ${BORDER}`}}>
          <input value={p.name} onChange={e=>setPlayers(ps=>ps.map((x,j)=>j===i?{...x,name:e.target.value}:x))}
            style={{flex:1,padding:"6px 8px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,outline:"none",minWidth:0}}/>
          <button onClick={()=>setPlayers(ps=>ps.map((x,j)=>j===i?{...x,team:nextTeam(x.team)}:x))}
            title="Tap to move to the next team"
            style={{padding:"5px 9px",background:"none",border:`1px solid ${teamOf(p.team).colorDisp}`,borderRadius:2,color:teamOf(p.team).colorDisp,fontSize:12,fontWeight:700,cursor:"pointer",flexShrink:0,maxWidth:78,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
            {teamOf(p.team).short}
          </button>
          <div style={{display:"flex",flexShrink:0}}>
            <button onClick={()=>adj(i,-0.1)} style={{width:24,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"2px 0 0 2px",color:MUTED,cursor:"pointer",fontSize:14,lineHeight:1}}>−</button>
            <div style={{width:48,height:28,background:CARD2,border:`1px solid ${BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:"var(--accent)"}}>{fmtH(p.hcp)}</div>
            <button onClick={()=>adj(i,0.1)} style={{width:24,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"0 2px 2px 0",color:MUTED,cursor:"pointer",fontSize:14,lineHeight:1}}>+</button>
          </div>
          <button onClick={()=>setPlayers(ps=>ps.filter((_,j)=>j!==i))} style={{background:"none",border:"none",color:"var(--danger)",cursor:"pointer",fontSize:16,padding:"0 2px",flexShrink:0}}>×</button>
        </div>
      ))}
      <button onClick={()=>setPlayers(ps=>[...ps,{name:"",team:teams[0].id,hcp:0}])}
        style={{width:"100%",marginTop:12,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"}}>
        + Add player
      </button>
    </div>
  );
}

function AdminCourses({ initDays, onSave, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [days, setDays] = useState(initDays.map(d=>({...d,rounds:d.rounds.map(r=>({...r,course:{...(r.course||{}),par:[...(r.course?.par||[])],hcp:[...(r.course?.hcp||[])],yardage:Array.from({length:18},(_,i)=>r.course?.yardage?.[i]||null)}}))})));
  const [saving, setSaving] = useState(false);
  const [selDay, setSelDay] = useState(0);
  const [selRound, setSelRound] = useState(0);
  const round = days[selDay]?.rounds[selRound] || {};
  const course = round.course || {};

  const updateCourse = patch => setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,course:{...r.course,...patch}})}));

  // Picking a tee sets the round's slope/rating (what Recalculate handicaps works from)
  // and takes that tee's own par/stroke index/yardage.
  const applyTee = (c, tee) => updateCourse(courseFromTee(c, tee));

  const updateHole = (field, hi, val) => {
    if (field==="yardage" && val.trim()==="") {
      setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,course:{...r.course,yardage:r.course.yardage.map((v,i)=>i===hi?null:v)}})}));
      return;
    }
    const n = parseInt(val); if (isNaN(n)) return;
    setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,course:{...r.course,[field]:r.course[field].map((v,i)=>i===hi?n:v)}})}));
  };
  const updateRoundField = (field, val) => {
    setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,[field]:val})}));
  };
  const handleSave = async () => { setSaving(true); await onSave(days); setSaving(false); onBack(); };
  return (
    <div>
      <AdminHeader title="Edit Courses" onBack={onBack} onSave={handleSave} saving={saving}/>
      {days.length>1&&<div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap"}}>{days.map((d,di)=><button key={di} onClick={()=>{setSelDay(di);setSelRound(0);}} style={{padding:"4px 10px",background:selDay===di?"var(--primary)":"none",border:`1px solid ${selDay===di?"var(--accent)":BORDER}`,borderRadius:2,color:selDay===di?"var(--on-primary)":MUTED,fontSize:12,cursor:"pointer"}}>{d.label}</button>)}</div>}
      {days[selDay]?.rounds.length>1&&<div style={{display:"flex",gap:6,marginBottom:10}}>{days[selDay].rounds.map((_,ri)=><button key={ri} onClick={()=>setSelRound(ri)} style={{padding:"4px 10px",background:selRound===ri?"var(--primary)":"none",border:`1px solid ${selRound===ri?"var(--accent)":BORDER}`,borderRadius:2,color:selRound===ri?"var(--on-primary)":MUTED,fontSize:12,cursor:"pointer"}}>Round {ri+1}</button>)}</div>}
      <div style={{marginBottom:12}}>
        <div style={{fontSize:12,color:MUTED,marginBottom:4}}>Course name</div>
        <CourseSearch key={`${selDay}-${selRound}`} query={course.name||""} onQueryChange={name=>updateCourse({name})}
          onTee={applyTee} selectedTee={course.teeName}/>
        <select value="" onChange={e=>{const c=BUILT_IN_COURSES.find(x=>x.name===e.target.value); if(!c) return; if(c.tees?.length) applyTee(c,c.tees[0]); else updateCourse({...courseFromTee(c),slope:null,rating:null,teeName:null});}}
          style={{width:"100%",marginTop:8,padding:"9px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:14,outline:"none",cursor:"pointer"}}>
          <option value="">…or load a saved course</option>
          {[...BUILT_IN_COURSES].sort((a,b)=>a.name.localeCompare(b.name)).map(c=><option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        {course.teeName&&<div style={{fontSize:12,color:"var(--accent)",marginTop:8}}>Playing the {course.teeName} tees · Rating {course.rating} · Slope {course.slope} — strokes for matches not yet started update automatically when you save.</div>}
      </div>
      {/* Side contests for this round: the hole for each, or none. Longest drive is
          offered on par 4s and 5s only, closest to the pin on par 3s only. */}
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        {[["ld","Longest drive hole"],["ctp","Closest to the pin hole"]].map(([t,label])=>(
          <div key={t} style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,color:MUTED,marginBottom:4}}>{label}</div>
            <select value={round.contests?.[t]??""} onChange={e=>updateRoundField("contests",{...(round.contests||{}),[t]:e.target.value===""?null:Number(e.target.value)})}
              style={{width:"100%",padding:"9px 8px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",cursor:"pointer"}}>
              <option value="">None</option>
              {(course.par||[]).map((p,i)=>(t==="ctp"?p===3:p!==3)&&<option key={i} value={i}>Hole {i+1} · par {p}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        <div style={{flex:1}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:4}}>Holes</div>
          <div style={{display:"flex",gap:6}}>
            {[18,9].map(n=>(
              <button key={n} onClick={()=>updateRoundField("totalHoles",n===18?undefined:n)}
                style={{flex:1,padding:"8px 0",background:(round.totalHoles||18)===n?"var(--primary)":CARD2,border:`1px solid ${(round.totalHoles||18)===n?"var(--accent)":BORDER}`,borderRadius:2,color:(round.totalHoles||18)===n?"var(--on-primary)":TEXT,fontSize:14,fontWeight:700,cursor:"pointer"}}>{n}</button>
            ))}
          </div>
        </div>
        <div style={{flex:1}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:4}}>Point value</div>
          <input type="number" step={0.5} min={0.5} max={5}
            value={round.pointValue??1}
            onChange={e=>{const v=parseFloat(e.target.value); if(!isNaN(v)) updateRoundField("pointValue",v===1?undefined:v);}}
            style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontWeight:700}}/>
        </div>
      </div>
      {(round.totalHoles||18)===9&&<div style={{fontSize:12,color:MUTED,marginBottom:12}}>Set which 9 holes each match plays via its "start hole" field in the Matchups editor (hole 1 = front 9, hole 10 = back 9).</div>}
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        {[["slope","Slope rating",55,155,1],["rating","Course rating",60,85,0.1]].map(([field,label,mn,mx,step])=>(
          <div key={field} style={{flex:1}}>
            <div style={{fontSize:12,color:MUTED,marginBottom:4}}>{label}</div>
            <input type="number" step={step} min={mn} max={mx}
              value={course[field]??(field==="slope"?113:(course.par?.reduce((a,b)=>a+b,0)||72))}
              onChange={e=>{
                const v=parseFloat(e.target.value); if(isNaN(v)) return;
                setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,course:{...r.course,[field]:v}})}));
              }}
              style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontWeight:700}}/>
          </div>
        ))}
        <div style={{textAlign:"center",paddingTop:18}}>
          <div style={{fontSize:12,color:MUTED}}>Par</div>
          <div style={{fontSize:16,fontWeight:700,color:TEXT}}>{course.par?.reduce((a,b)=>a+b,0)||"—"}</div>
        </div>
      </div>
      {["par","hcp","yardage"].map(field=>(
        <div key={field} style={{marginBottom:12}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:6}}>{field==="par"?"Par per hole":field==="hcp"?"Handicap index":"Yardage"}</div>
          <div style={{overflowX:"auto"}}>
            <div style={{display:"flex",gap:3,minWidth:"max-content"}}>
              {Array.from({length:18},(_,i)=>(
                <div key={i} style={{textAlign:"center"}}>
                  <div style={{fontSize:12,color:MUTED,marginBottom:2}}>{i+1}</div>
                  <input type="number" min={field==="par"?3:field==="hcp"?1:1} max={field==="par"?5:field==="hcp"?18:700}
                    value={field==="yardage"?(course.yardage?.[i]??""):(course[field]?.[i]||(field==="par"?4:i+1))}
                    placeholder={field==="yardage"?"—":undefined}
                    onChange={e=>updateHole(field,i,e.target.value)}
                    style={{width:field==="yardage"?38:30,height:30,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,textAlign:"center",outline:"none",padding:0}}/>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Match ids encode the round in their hundreds digit, so a day tops out well below 10 rounds.
const MAX_ROUNDS_PER_DAY = 4;

// A new round starts on the same course as the round before it (most trips play
// a course twice in a day); "Edit Courses" changes it.
const newRoundAfter = prev => ({
  format:"2v2 Best Ball",
  course: prev?.course ? {...prev.course} : {name:"",par:Array(18).fill(4),hcp:Array.from({length:18},(_,i)=>i+1),slope:113,rating:72},
});

function AdminRounds({ initDays, cupPlayers, onSave, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [days, setDays] = useState(initDays.map(d=>({...d,rounds:d.rounds.map(r=>({...r,...(r.groups?{groups:r.groups.map(g=>({...g,players:[...(g.players||[])]}))}:{})}))})));
  const [saving, setSaving] = useState(false);
  const handleSave = async () => { setSaving(true); await onSave(days); setSaving(false); onBack(); };

  // Removing a round also drops its matches, and shifts the roundIdx of any
  // later rounds in the same day down by one so they stay contiguous — the
  // actual match-id renumbering (ids encode dayIdx/roundIdx) happens in
  // saveAdminRounds when this gets saved.
  const removeRound = (di, ri) => {
    if (!window.confirm("Remove this round? Its matches and any scores already entered will be deleted permanently once you save.")) return;
    setDays(ds=>ds.map((d,i)=>{
      if (i!==di) return d;
      return {
        ...d,
        rounds: d.rounds.filter((_,j)=>j!==ri),
        matches: d.matches
          .filter(m=>(m.roundIdx??0)!==ri)
          .map(m=>(m.roundIdx??0)>ri ? {...m, roundIdx:(m.roundIdx??0)-1} : m),
      };
    }));
  };

  const setRound = (di, ri, fn) => setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,rounds:d.rounds.map((r,j)=>j!==ri?r:fn(r))}));

  // New rounds go at the end of the day, so no existing match ids shift.
  const addRound = (di, warmup) => setDays(ds=>ds.map((d,i)=>{
    if (i!==di) return d;
    const r = newRoundAfter(d.rounds[d.rounds.length-1]);
    return {...d, rounds:[...d.rounds, warmup
      ? {...r, format:"Warmup", pointValue:0, id:`w${Date.now().toString(36)}`, groups:[{teeTime:"",players:[]}]}
      : r]};
  }));

  const addDay = () => setDays(ds=>[...ds, {label:`Day ${ds.length+1}`, rounds:[newRoundAfter(ds[ds.length-1]?.rounds?.[0])], matches:[]}]);

  const setGroup = (di, ri, gi, fn) => setRound(di, ri, r=>({...r, groups:r.groups.map((g,k)=>k!==gi?g:fn(g))}));
  const togglePlayer = (di, ri, gi, name) => setGroup(di, ri, gi, g=>({...g, players:g.players.includes(name)?g.players.filter(n=>n!==name):[...g.players,name]}));

  const chip = on => ({padding:"5px 9px",background:on?"var(--primary)":"none",border:`1px solid ${on?"var(--accent)":BORDER}`,borderRadius:2,color:on?"var(--on-primary)":MUTED,fontSize:12,cursor:"pointer",fontWeight:on?800:400});
  const dashed = {flex:1,padding:"8px",background:"none",border:`1px dashed ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"};

  return (
    <div>
      <AdminHeader title="Edit Rounds" onBack={onBack} onSave={handleSave} saving={saving}/>
      {days.map((day,di)=>(
        <div key={di} style={{marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:8}}>{day.label}</div>
          {day.rounds.map((r,ri)=>(
            <div key={ri} style={{background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,padding:12,marginBottom:8}}>
              {day.rounds.length>1&&
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <div style={{fontSize:12,color:MUTED}}>Round {ri+1}</div>
                  <button onClick={()=>removeRound(di,ri)} title="Remove this round (deletes its matches and scores)"
                    style={{background:"none",border:"none",color:"var(--danger)",cursor:"pointer",fontSize:14,lineHeight:1}}>×</button>
                </div>}
              {isWarmup(r) ? (
                <div>
                  <div style={{fontSize:12,color:MUTED,marginBottom:8}}>Warmup · no points · tee-time groups</div>
                  {(r.groups||[]).map((g,gi)=>{
                    // A player can only be in one group per warmup.
                    const taken = new Set((r.groups||[]).flatMap((x,k)=>k===gi?[]:x.players||[]));
                    return (
                      <div key={gi} style={{borderTop:`1px solid ${BORDER}`,padding:"8px 0"}}>
                        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:6}}>
                          <div style={{fontSize:12,color:MUTED}}>Group {gi+1}</div>
                          <input value={g.teeTime||""} placeholder="Tee time" onChange={e=>setGroup(di,ri,gi,x=>({...x,teeTime:e.target.value}))}
                            style={{flex:1,padding:"5px 8px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,outline:"none",minWidth:0}}/>
                          <button onClick={()=>setRound(di,ri,x=>({...x,groups:(x.groups||[]).filter((_,k)=>k!==gi)}))} title="Remove group"
                            style={{background:"none",border:"none",color:"var(--danger)",cursor:"pointer",fontSize:14,lineHeight:1}}>×</button>
                        </div>
                        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                          {cupPlayers.filter(p=>!taken.has(p.name)).map(p=>(
                            <button key={p.name} onClick={()=>togglePlayer(di,ri,gi,p.name)} style={chip(g.players.includes(p.name))}>{p.name}</button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <button onClick={()=>setRound(di,ri,x=>({...x,groups:[...(x.groups||[]),{teeTime:"",players:[]}]}))} style={{...dashed,width:"100%",marginTop:6}}>+ Add group</button>
                </div>
              ) :
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {["2v2 Best Ball","Singles","Scramble","Shamble"].map(f=>(
                  <button key={f} onClick={()=>setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,rounds:d.rounds.map((x,j)=>j!==ri?x:{...x,format:f})}))}
                    style={{padding:"6px 12px",background:r.format===f?"var(--primary)":"none",border:`1px solid ${r.format===f?"var(--accent)":BORDER}`,borderRadius:2,color:r.format===f?"var(--on-primary)":MUTED,fontSize:12,cursor:"pointer",fontWeight:r.format===f?800:400}}>
                    {f}
                  </button>
                ))}
              </div>}
            </div>
          ))}
          {day.rounds.length<MAX_ROUNDS_PER_DAY&&(
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>addRound(di,false)} style={dashed}>+ Add round</button>
              <button onClick={()=>addRound(di,true)} style={dashed}>+ Add warmup</button>
            </div>
          )}
        </div>
      ))}
      <button onClick={addDay} style={{...dashed,width:"100%",padding:"10px"}}>+ Add day</button>
      <div style={{fontSize:12,color:MUTED,marginTop:10,lineHeight:1.5}}>New rounds copy the previous round's course; change it in Edit Courses. Add matches in Edit Matchups.</div>
    </div>
  );
}

function AdminMatchups({ initDays, cupPlayers, teams, onSave, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [days, setDays] = useState(initDays.map(d=>({...d,matches:d.matches.map(m=>({...m}))})));
  const [saving, setSaving] = useState(false);
  // With more than two teams the pairing is per match, so the editor exposes a
  // team picker on each side and filters the player lists to that team.
  const pickTeams = teams.length > 2;
  const sidesOf = m => matchTeams(teams, m);
  const rosterOf = t => cupPlayers.filter(p=>p.team===t.id);

  // Changing which team plays a side invalidates whoever was picked for it.
  const setSideTeam = (di, matchId, side, teamId) => setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:d.matches.map(m=>{
    if (m.id!==matchId) return m;
    const n = side==="A" ? "1" : "2";
    return {...m, [side==="A"?"teamA":"teamB"]:teamId,
            [`player${n}a`]:"", [`hcp${n}a`]:0, [`player${n}b`]:m[`player${n}b`]===null?null:"", [`hcp${n}b`]:0};
  })}));

  const setField = (di, matchId, field, val) => setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:d.matches.map(m=>{
    // Two singles in one group tee off together, so they share a start hole.
    if (field==="startHole"&&m.id!==matchId&&m.companionId===matchId) return {...m,startHole:val};
    if (m.id!==matchId) return m;
    if (!field.startsWith("player")) return {...m,[field]:val};
    // Picking a player re-strokes the match off its low man (see matchStrokes).
    const next={...m,[field]:val||""};
    const round=ds[di].rounds?.[m.roundIdx??0];
    if (!round?.course?.par?.length||!next.player1a||!next.player2a) return next;
    return {...next,...matchStrokes(next,n=>cupPlayers.find(p=>p.name===n)?.hcp||0,round.course,next.format||round.format,round.totalHoles||18)};
  })}));

  const moveMatch = (di, matchId, direction, ri) => setDays(ds=>ds.map((d,i)=>{
    if (i!==di) return d;
    const riIndices=d.matches.map((m,idx)=>((m.roundIdx??0)===ri?idx:-1)).filter(idx=>idx>=0);
    const riMatchPos=riIndices.findIndex(idx=>d.matches[idx].id===matchId);
    const targetRiPos=riMatchPos+direction;
    if (targetRiPos<0||targetRiPos>=riIndices.length) return d;
    const newMatches=[...d.matches];
    [newMatches[riIndices[riMatchPos]],newMatches[riIndices[targetRiPos]]]=[newMatches[riIndices[targetRiPos]],newMatches[riIndices[riMatchPos]]];
    return {...d,matches:newMatches};
  }));

  const addMatch = (di, ri) => {
    const riMs = days[di].matches.filter(m=>m.roundIdx===ri);
    const base = (di+1)*1000+(ri+1)*100;
    const maxId = riMs.length>0 ? Math.max(...riMs.map(m=>m.id)) : base;
    const newId = Math.max(maxId+1, base+riMs.length+1);
    setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:[...d.matches,{id:newId,roundIdx:ri,teamA:teams[0].id,teamB:teams[1].id,player1a:"",player1b:null,player2a:"",player2b:null,hcp1a:0,hcp1b:0,hcp2a:0,hcp2b:0,teeTime:"",scores:Array(18).fill(null),disputes:[]}]}));
  };

  const removeMatch = (di, matchId) => setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:d.matches.filter(m=>m.id!==matchId)}));

  const recalcHcps = (di, ri) => {
    const round = days[di]?.rounds[ri];
    if (!round?.course?.par?.length) return;
    const indexOf = name => cupPlayers.find(p=>p.name===name)?.hcp||0;
    setDays(ds=>ds.map((d,dii)=>dii!==di?d:{...d,matches:d.matches.map(m=>(m.roundIdx??0)!==ri||(m.format&&m.format!==round.format)?m:{...m,...matchStrokes(m,indexOf,round.course,m.format||round.format,round.totalHoles||18)})}));
  };

  // A best-ball group of weaker players can play its match as a scramble instead:
  // no strokes to start (team HCPs can still be set), back to the round's format
  // and re-stroked when unticked.
  const setScramble = (di, matchId, on) => setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:d.matches.map(mx=>{
    if(mx.id!==matchId) return mx;
    if(on) return {...mx,format:"Scramble",hcp1a:0,hcp1b:0,hcp2a:0,hcp2b:0};
    const {format:_,...rest}=mx;
    const round=d.rounds[mx.roundIdx??0];
    if(!round?.course?.par?.length||!rest.player1a||!rest.player2a) return rest;
    return {...rest,...matchStrokes(rest,n=>cupPlayers.find(p=>p.name===n)?.hcp||0,round.course,round.format,round.totalHoles||18)};
  })}));

  const handleSave = async () => {
    setSaving(true);
    const rounded = days.map(d=>({...d,matches:d.matches.map(m=>({
      ...m,
      hcp1a:Math.round((parseFloat(m.hcp1a)||0)*10)/10,
      hcp1b:Math.round((parseFloat(m.hcp1b)||0)*10)/10,
      hcp2a:Math.round((parseFloat(m.hcp2a)||0)*10)/10,
      hcp2b:Math.round((parseFloat(m.hcp2b)||0)*10)/10,
    }))}));
    await onSave(rounded);
    setSaving(false);
    onBack();
  };

  const PSel = ({di,matchId,field,side,isScramble,format})=>{
    const m=days[di].matches.find(x=>x.id===matchId);
    const opts=rosterOf(side==="A"?sidesOf(m).a:sidesOf(m).b);
    return (
      <select value={m?.[field]||""} onChange={e=>{
        const val=e.target.value;
        setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,matches:d.matches.map(mx=>{
          if(mx.id!==matchId) return mx;
          const player=cupPlayers.find(p=>p.name===val);
          // For scramble, don't auto-set hcp from player — team hcp is set separately
          // Picking a player re-strokes the match off its low man (see recalcHcps).
          const next={...mx,[field]:val||""};
          const round=days[di].rounds[mx.roundIdx??0];
          if(!round?.course?.par?.length||!next.player1a||!next.player2a) return next;
          if(mx.format&&mx.format!==round.format) return next; // its own format keeps its own strokes
          return {...next,...matchStrokes(next,n=>cupPlayers.find(p=>p.name===n)?.hcp||0,round.course,format||round.format,round.totalHoles||18)};
        })}));
      }}
        style={{flex:1,padding:"5px 6px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,cursor:"pointer",minWidth:0}}>
        <option value="">—</option>
        {opts.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}
      </select>
    );
  };

  const HcpStepper = ({di,matchId,field,color})=>{
    const m=days[di].matches.find(x=>x.id===matchId);
    const raw=m?.[field];
    const display=raw===undefined||raw===""?"":raw;
    const setVal=(v)=>setDays(ds=>ds.map((day,i)=>i!==di?day:{...day,matches:day.matches.map(mx=>mx.id!==matchId?mx:{...mx,[field]:v})}));
    const adj=(d)=>{
      const cur=parseFloat(raw)||0;
      const next=Math.max(0,Math.round((cur+d)*10)/10);
      setVal(next);
    };
    return (
      <div style={{display:"flex",alignItems:"center",gap:0}}>
        <button onClick={()=>adj(-0.1)} style={{width:22,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"2px 0 0 2px",color:MUTED,cursor:"pointer",fontSize:12,lineHeight:1}}>−</button>
        <input
          type="number" inputMode="decimal" step="0.1" min="0"
          value={display}
          onChange={e=>setVal(e.target.value)}
          onBlur={e=>{
            const n=parseFloat(e.target.value);
            if(isNaN(n)) setVal(0); else setVal(Math.round(n*10)/10);
          }}
          style={{width:44,height:28,background:CARD2,border:`1px solid ${BORDER}`,borderLeft:"none",borderRight:"none",textAlign:"center",fontSize:12,fontWeight:700,color,outline:"none",MozAppearance:"textfield"}}
        />
        <button onClick={()=>adj(0.1)} style={{width:22,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"0 2px 2px 0",color:MUTED,cursor:"pointer",fontSize:12,lineHeight:1}}>+</button>
      </div>
    );
  };

  return (
    <div>
      <AdminHeader title="Edit Matchups" onBack={onBack} onSave={handleSave} saving={saving}/>
      {days.map((day,di)=>(
        <div key={di} style={{marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:8}}>{day.label}</div>
          {day.rounds.map((r,ri)=>{
            if (isWarmup(r)) return (
              <div key={ri} style={{marginBottom:10,fontSize:12,color:MUTED}}>Round {ri+1} · Warmup: tee-time groups and scores only, no matches or points</div>
            );
            const rMs=day.matches.filter(m=>(m.roundIdx??0)===ri);
            const isSingles=r.format==="Singles";
            return (
              <div key={ri} style={{marginBottom:10}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                  {day.rounds.length>1
                    ? <div style={{fontSize:12,color:MUTED}}>Round {ri+1} · {r.format}</div>
                    : <div/>}
                  <button onClick={()=>recalcHcps(di,ri)}
                    style={{padding:"4px 10px",background:"none",border:`1px solid var(--accent)`,borderRadius:2,color:"var(--accent)",fontSize:12,fontWeight:700,cursor:"pointer"}}>
                    ⟳ Recalculate handicaps
                  </button>
                </div>
                {rMs.map((m,mi)=>{
                  const isScramble=(m.format||r.format)==="Scramble";
                  return (
                  <div key={m.id} style={{background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,padding:10,marginBottom:8}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                      <div style={{display:"flex",alignItems:"center",gap:4}}>
                        <input value={m.teeTime||""} onChange={e=>setField(di,m.id,"teeTime",e.target.value)} placeholder="Tee time"
                          style={{width:70,padding:"3px 6px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,outline:"none"}}/>
                        {/* The hole this match tees off on, for shotgun or split starts — not a
                            group number. Anything other than hole 1 is called out in the accent color. */}
                        <label title="The hole this match starts on. Leave on hole 1 unless it's a shotgun or split start."
                          style={{display:"flex",alignItems:"center",gap:4,padding:"2px 4px 2px 6px",border:`1px solid ${(m.startHole||0)?"var(--accent)":BORDER}`,borderRadius:2,background:(m.startHole||0)?`color-mix(in srgb, var(--accent) 12%, transparent)`:"none"}}>
                          <span style={{fontSize:12,color:(m.startHole||0)?"var(--accent)":MUTED,whiteSpace:"nowrap"}}>Starts on</span>
                          <select value={m.startHole||0} onChange={e=>setField(di,m.id,"startHole",parseInt(e.target.value,10)||0)}
                            style={{background:"none",border:"none",color:(m.startHole||0)?"var(--accent)":TEXT,fontSize:12,fontWeight:(m.startHole||0)?800:400,outline:"none",padding:0,cursor:"pointer"}}>
                            {Array.from({length:18},(_,h)=><option key={h} value={h}>{h===0?"Hole 1":`Hole ${h+1} (shotgun)`}</option>)}
                          </select>
                        </label>
                        <div style={{display:"flex",flexDirection:"column",gap:1}}>
                          <button onClick={()=>moveMatch(di,m.id,-1,ri)} disabled={mi===0}
                            style={{width:20,height:18,background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:mi===0?"var(--faint)":MUTED,cursor:mi===0?"default":"pointer",fontSize:12,lineHeight:1,padding:0}}>▲</button>
                          <button onClick={()=>moveMatch(di,m.id,1,ri)} disabled={mi===rMs.length-1}
                            style={{width:20,height:18,background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:mi===rMs.length-1?"var(--faint)":MUTED,cursor:mi===rMs.length-1?"default":"pointer",fontSize:12,lineHeight:1,padding:0}}>▼</button>
                        </div>
                      </div>
                      <button onClick={()=>removeMatch(di,m.id)} style={{background:"none",border:"none",color:"var(--danger)",cursor:"pointer",fontSize:14}}>×</button>
                    </div>
                    {pickTeams&&(
                      <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6}}>
                        {["A","B"].map(side=>{
                          const t=side==="A"?sidesOf(m).a:sidesOf(m).b;
                          return (
                            <div key={side} style={{flex:1,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                              {side==="B"&&<span style={{fontSize:12,color:MUTED,flexShrink:0}}>vs</span>}
                              <select value={t.id} onChange={e=>setSideTeam(di,m.id,side,e.target.value)}
                                style={{flex:1,padding:"4px 6px",background:CARD2,border:`1px solid ${t.colorDisp}`,borderRadius:2,color:t.colorDisp,fontSize:12,fontWeight:700,cursor:"pointer",minWidth:0}}>
                                {teams.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:5}}>
                      <span style={{fontSize:12,color:sidesOf(m).a.colorDisp,fontWeight:700,width:pickTeams?24:10,flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pickTeams?sidesOf(m).a.short:"A"}</span>
                      <PSel di={di} matchId={m.id} field="player1a" side="A" isScramble={isScramble} format={m.format||r.format}/>
                      {!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1a" color={sidesOf(m).a.colorDisp}/>}
                      {!isSingles&&<PSel di={di} matchId={m.id} field="player1b" side="A" isScramble={isScramble} format={m.format||r.format}/>}
                      {!isSingles&&!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1b" color={sidesOf(m).a.colorDisp}/>}
                      {isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1a" color={sidesOf(m).a.colorDisp}/>}
                    </div>
                    <div style={{display:"flex",gap:6,alignItems:"center"}}>
                      <span style={{fontSize:12,color:sidesOf(m).b.colorDisp,fontWeight:700,width:pickTeams?24:10,flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pickTeams?sidesOf(m).b.short:"B"}</span>
                      <PSel di={di} matchId={m.id} field="player2a" side="B" isScramble={isScramble} format={m.format||r.format}/>
                      {!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2a" color={sidesOf(m).b.colorDisp}/>}
                      {!isSingles&&<PSel di={di} matchId={m.id} field="player2b" side="B" isScramble={isScramble} format={m.format||r.format}/>}
                      {!isSingles&&!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2b" color={sidesOf(m).b.colorDisp}/>}
                      {isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2a" color={sidesOf(m).b.colorDisp}/>}
                    </div>
                    {isScramble&&<div style={{fontSize:12,color:MUTED,marginTop:4}}>Team HCP (lowest = 0)</div>}
                    {!isScramble&&<div style={{fontSize:12,color:MUTED,marginTop:4}}>HCP · lowest = 0{r.format==="Shamble"?` · ${SHAMBLE_ALLOWANCE*100}% allowance`:""}</div>}
                    {!isSingles&&r.format!=="Scramble"&&(
                      <label style={{display:"flex",alignItems:"center",gap:6,marginTop:8,paddingTop:8,borderTop:`1px solid ${BORDER}`,fontSize:12,color:isScramble?"var(--accent)":MUTED,fontWeight:700,cursor:"pointer"}}>
                        <input type="checkbox" checked={isScramble} onChange={e=>setScramble(di,m.id,e.target.checked)}
                          style={{width:16,height:16,margin:0,accentColor:"var(--accent)",cursor:"pointer"}}/>
                        Play this match as a scramble{isScramble?" · no strokes unless you set team HCPs":""}
                      </label>
                    )}
                  </div>
                  );
                })}
                <button onClick={()=>addMatch(di,ri)} style={{width:"100%",padding:"8px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"}}>+ Add match</button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function AdminAdmins({ allPlayers, initAdminPlayers, onSave, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [adminPlayers, setAdminPlayers] = useState(initAdminPlayers || []);
  const [saving, setSaving] = useState(false);

  const toggle = (name) =>
    setAdminPlayers(prev => prev.includes(name) ? prev.filter(n=>n!==name) : [...prev, name]);

  const handleSave = async () => { setSaving(true); await onSave(adminPlayers); setSaving(false); onBack(); };

  return (
    <div>
      <AdminHeader title="Admin Access" onBack={onBack} onSave={handleSave} saving={saving}/>
      <div style={{fontSize:12,color:MUTED,marginBottom:16,lineHeight:1.5}}>
        Players with admin can edit matchups, scores, courses, and settings.
      </div>
      {allPlayers.length === 0 && (
        <div style={{fontSize:12,color:MUTED,padding:"8px 0"}}>No players found. Add players first.</div>
      )}
      {allPlayers.map(name => {
        const isOn = adminPlayers.includes(name);
        return (
          <div key={name} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${BORDER}`}}>
            <div style={{fontSize:14,color:TEXT,fontWeight:600}}>{name}</div>
            <button onClick={()=>toggle(name)}
              style={{padding:"5px 16px",background:isOn?"var(--primary)":"none",border:`1px solid ${isOn?"var(--accent)":BORDER}`,borderRadius:2,color:isOn?"var(--on-primary)":MUTED,fontSize:12,fontWeight:700,cursor:"pointer"}}>
              {isOn?"Admin":"player"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function AdminScores({ days, onOpenMatch, onBack }) {
  const { CARD2, BORDER, TEXT, MUTED } = useTheme();
  return (
    <div>
      <AdminHeader title="Edit Scores" onBack={onBack}/>
      {days.map((day,di)=>(
        <div key={di} style={{marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:8}}>{day.label}</div>
          {day.matches.length===0&&<div style={{fontSize:12,color:MUTED,padding:"8px 0"}}>No matches yet.</div>}
          {day.matches.map(m=>(
            <button key={m.id} onClick={()=>onOpenMatch(di,m)}
              style={{width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,cursor:"pointer",marginBottom:6,textAlign:"left"}}>
              <div>
                <div style={{fontWeight:700}}>{m.player1a||"—"}{m.player1b?` & ${m.player1b}`:""}</div>
                <div style={{color:MUTED,fontSize:12}}>vs {m.player2a||"—"}{m.player2b?` & ${m.player2b}`:""}</div>
              </div>
              <div style={{display:"flex",color:MUTED}}><Icon name="edit" size={14}/></div>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── CupView ───────────────────────────────────────────────────────────────────
export default function CupView({ user }) {
  const { cupId } = useParams();
  const nav = useNavigate();
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, MUTED2, theme } = useTheme();

  const [meta, setMeta] = useState(null);
  const [days, setDays] = useState([]);
  const [cupPlayers, setCupPlayers] = useState([]);
  const [loaded, setLoaded] = useState(false);
  // Longest drive / closest to the pin: current leaders, and the prompt a group
  // gets after confirming one of those holes.
  const [contests, setContests] = useState({});
  const [contestAsk, setContestAsk] = useState(null);
  const [contestNext, setContestNext] = useState(null); // heads-up before a contest hole
  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/contests`),snap=>setContests(snap.val()||{}));
    return ()=>unsub();
  },[cupId]);
  // When scores last came in, shown as "updated 20s ago" while matches are live.
  const [lastUpdate, setLastUpdate] = useState(null);
  const [, setNowTick] = useState(0);
  useEffect(()=>{ const t=setInterval(()=>setNowTick(n=>n+1),15000); return ()=>clearInterval(t); },[]);
  const [tab, setTab] = useState("scoreboard");
  // Scrolled down the page: the big score panel shrinks to one line so the
  // board has room (hysteresis so it doesn't flicker at the threshold).
  const [compactScore, setCompactScore] = useState(false);
  useEffect(()=>{
    const onScroll=()=>{ const y=window.scrollY||document.documentElement.scrollTop||0; setCompactScore(c=>c?y>30:y>120); };
    window.addEventListener("scroll",onScroll,{passive:true});
    return ()=>window.removeEventListener("scroll",onScroll);
  },[]);
  // Scores tab: which slice of the card to show (a full 18 doesn't fit a phone).
  const [scoreView, setScoreView] = useState("front");
  const [boardDayOverride, setBoardDayOverride] = useState(null);
  const [currentPlayer, setCurrentPlayer] = useState(()=>{ try{return localStorage.getItem(`jr_player_${cupId}`)||"";}catch{return "";} });
  const [activeMatch, setActiveMatch] = useState(null);
  const [activeGroup, setActiveGroup] = useState(null);
  // The match opened on Standings to show its hole-by-hole card below it.
  const [expandedMatch, setExpandedMatch] = useState(null);
  // Review links: ?day=2 opens that day's board, ?score=2213 opens that match's scoring.
  const linkDone = useRef(false);
  const openRef = useRef(null); // openForScoring, set once it's defined below
  useEffect(()=>{
    if (linkDone.current||!currentPlayer||!openRef.current||!days.some(d=>d.matches.length)) return;
    linkDone.current=true;
    const openForScoring=openRef.current;
    const q=new URLSearchParams(window.location.search);
    const dq=parseInt(q.get("day"),10);
    if (dq>=1&&dq<=days.length) setBoardDayOverride(dq-1);
    const sq=parseInt(q.get("score"),10);
    if (sq){ const di=days.findIndex(d=>d.matches.some(m=>m.id===sq)); const m=di>=0&&days[di].matches.find(x=>x.id===sq);
      if (m&&((meta.adminPlayers||[]).includes(currentPlayer)||[m.player1a,m.player1b,m.player2a,m.player2b].includes(currentPlayer))) openForScoring(di,sq); }
  },[currentPlayer,days]);
  // The initials menu in the header.
  const [acctOpen, setAcctOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  // The tap-to-open score detail (max, projection) under the scoreboard.
  const [scoreDetail, setScoreDetail] = useState(false);
  // "Who are you?" search box.
  const [whoQuery, setWhoQuery] = useState("");
  // Standings filter: "all", "live", or a team id.
  const [boardFilter, setBoardFilter] = useState("all");
  // The match an admin picked to score in My Match, as "dayIdx:matchId".
  const [adminPick, setAdminPick] = useState(null);
  const [activeWarmup, setActiveWarmup] = useState(null); // { dayIdx, roundIdx, groupIdx }
  const [warmupScores, setWarmupScores] = useState({});
  const [offlineQueue, setOfflineQueue] = useState(()=>{ try{return JSON.parse(localStorage.getItem(`jr_queue_${cupId}`))||[];}catch{return [];} });
  const [syncStatus, setSyncStatus] = useState(null);
  const [matchCelebration, setMatchCelebration] = useState(null);

  const [adminSection, setAdminSection] = useState(null);

  const dirtyMatchIds = useRef(new Set());
  const prevMatchStates = useRef({});
  const prevWinnerRef = useRef(null);
  const confettiFired = useRef(false);
  const celebTimer = useRef(null);
  const rawMatchesRef = useRef(null);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/meta`),snap=>{ if(snap.exists()) setMeta(snap.val()); });
    return ()=>unsub();
  },[cupId]);

  // Only a cup's members (and its creator) can change it, so someone who
  // opens a cup link without having joined is asked for the invite code.
  const [isMember, setIsMember] = useState(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);
  useEffect(()=>{
    if (!user?.uid) return;
    const unsub = onValue(ref(db,`users/${user.uid}/cups/${cupId}`),snap=>setIsMember(snap.exists()));
    return ()=>unsub();
  },[cupId,user?.uid]);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/players`),snap=>{
      if (!snap.exists()) return;
      const data = snap.val();
      setCupPlayers(Object.values(data).filter(p=>p.name).sort((a,b)=>a.name.localeCompare(b.name)));
    });
    return ()=>unsub();
  },[cupId]);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/days`),snap=>{
      if (!snap.exists()) return;
      const rawDays = snap.val();
      const dayArr = (Array.isArray(rawDays)?rawDays:Object.values(rawDays)).map(bestBallWording);
      setDays(prev=>{
        const base = dayArr.map((d,di)=>({
          ...(prev[di]||{matches:[]}),
          ...d,
          rounds: d.rounds || [{ format:d.format, course:d.course }],
          matches:(prev[di]||{matches:[]}).matches,
        }));
        // Apply any already-received raw matches (handles race condition where matches listener fires first)
        if (rawMatchesRef.current) {
          const dayMatches = base.map(()=>[]);
          Object.entries(rawMatchesRef.current).forEach(([matchKey,m])=>{
            const num = parseInt(matchKey.replace("m",""));
            let dayIdx, roundIdx;
            if (num>=1000){dayIdx=Math.floor(num/1000)-1;roundIdx=Math.floor((num%1000)/100)-1;}
            else{dayIdx=Math.floor(num/100)-1;roundIdx=0;}
            if (dayIdx>=0&&dayIdx<base.length)
              dayMatches[dayIdx].push({id:num,roundIdx,...m,scores:Array(18).fill(null),disputes:[]});
          });
          return base.map((day,di)=>({...day,matches:dayMatches[di].length>0?dayMatches[di].sort((a,b)=>a.id-b.id):day.matches}));
        }
        return base;
      });
    });
    return ()=>unsub();
  },[cupId]);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/matches`),snap=>{
      if (!snap.exists()){ setLoaded(true); return; }
      const rawMatches = snap.val();
      rawMatchesRef.current = rawMatches;
      setDays(prev=>{
        if (!prev.length) return prev;
        const dayMatches = prev.map(()=>[]);
        Object.entries(rawMatches).forEach(([matchKey,m])=>{
          const num = parseInt(matchKey.replace("m",""));
          let dayIdx, roundIdx;
          if (num >= 1000) {
            // New scheme: m${(di+1)*1000 + (ri+1)*100 + matchNum}
            dayIdx = Math.floor(num/1000)-1;
            roundIdx = Math.floor((num%1000)/100)-1;
          } else {
            // Old scheme: m${(di+1)*100 + matchNum}
            dayIdx = Math.floor(num/100)-1;
            roundIdx = 0;
          }
          if (dayIdx>=0&&dayIdx<prev.length)
            dayMatches[dayIdx].push({id:num,roundIdx,...m,scores:Array(18).fill(null),disputes:[]});
        });
        return prev.map((day,di)=>({
          ...day,
          matches:dayMatches[di].length>0?dayMatches[di].sort((a,b)=>a.id-b.id):day.matches,
        }));
      });
    });
    return ()=>unsub();
  },[cupId]);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/scores`),snap=>{
      const data = snap.val();
      setLastUpdate(Date.now());
      setDays(prev=>prev.map(day=>({
        ...day,
        matches:day.matches.map(m=>{
          if (dirtyMatchIds.current.has(m.id)) return m;
          const fb = data?.[`m${m.id}`];
          if (!fb) return m;
          const scores = Array.isArray(fb.scores)?fb.scores:Array.from({length:18},(_,i)=>fb.scores?.[i]??null);
          const disputes = fb.disputes?Object.values(fb.disputes).filter(v=>v!=null):[];
          return {
            ...m, scores, disputes,
            hcp1a:fb.hcp1a??m.hcp1a, hcp1b:fb.hcp1b??m.hcp1b,
            hcp2a:fb.hcp2a??m.hcp2a, hcp2b:fb.hcp2b??m.hcp2b,
            grossP1a:fb.grossP1a?Array.from({length:18},(_,i)=>fb.grossP1a[i]??null):null,
            grossP1b:fb.grossP1b?Array.from({length:18},(_,i)=>fb.grossP1b[i]??null):null,
            grossP2a:fb.grossP2a?Array.from({length:18},(_,i)=>fb.grossP2a[i]??null):null,
            grossP2b:fb.grossP2b?Array.from({length:18},(_,i)=>fb.grossP2b[i]??null):null,
            // Sudden-death playoff holes, played beyond regulation when a match is set up
            // to allow extra holes and ends level — parallel arrays, one entry per extra hole.
            extra:fb.extra?Object.values(fb.extra):[],
            extraGrossA:fb.extraGrossA?Object.values(fb.extraGrossA):[],
            extraGrossB:fb.extraGrossB?Object.values(fb.extraGrossB):[],
          };
        }),
      })));
      setLoaded(true);
    });
    return ()=>unsub();
  },[cupId]);

  useEffect(()=>{
    const unsub = onValue(ref(db,`cups/${cupId}/warmupScores`),snap=>setWarmupScores(snap.val()||{}));
    return ()=>unsub();
  },[cupId]);

  const saveWarmupHole = (roundId, hole, vals) => update(ref(db,`cups/${cupId}/warmupScores/${roundId}`),
    Object.fromEntries(Object.entries(vals).map(([name,v])=>[`${warmupKey(name)}/${hole}`, v])));

  // Strokes follow from the players' indexes and the tees being played, so when
  // either changes, every match that hasn't started yet is re-stroked: course
  // handicaps from slope and rating, lowest in the match plays off zero. Matches
  // under way keep the strokes they started with.
  const restrokeUnstarted = async (roundsByDay, players) => {
    const indexOf = name => players.find(p=>p.name===name)?.hcp || 0;
    const updates = {};
    days.forEach((d,di)=>d.matches.forEach(m=>{
      if ((m.scores||[]).some(v=>v!=null) || !m.player1a || !m.player2a) return;
      const round = roundsByDay[di]?.[m.roundIdx??0];
      if (!round?.course?.par?.length || isWarmup(round)) return;
      // A match given its own format (a no-strokes scramble in a best-ball round)
      // keeps the strokes it was set up with.
      if (m.format && round.format && m.format!==round.format) return;
      const st = matchStrokes(m, indexOf, round.course, m.format||round.format, round.totalHoles||18);
      for (const k of ["hcp1a","hcp1b","hcp2a","hcp2b"]) if ((m[k]||0)!==st[k]) updates[`matches/m${m.id}/${k}`]=st[k];
    }));
    if (Object.keys(updates).length) await update(ref(db,`cups/${cupId}`),updates);
  };

  const saveAdminPlayers = async (players) => {
    const obj = {};
    players.forEach(p=>{ if(p.name.trim()) obj[p.name.trim().toLowerCase().replace(/\s+/g,"_")]={name:p.name.trim(),team:p.team,hcp:p.hcp||0}; });
    await set(ref(db,`cups/${cupId}/players`),obj);
    await restrokeUnstarted(days.map(d=>d.rounds), players.filter(p=>p.name.trim()).map(p=>({name:p.name.trim(),hcp:p.hcp||0})));
  };

  const saveAdminDays = async (editedDays) => {
    for (let di=0; di<editedDays.length; di++) {
      const d = editedDays[di];
      await set(ref(db,`cups/${cupId}/days/${di}`),{
        label:d.label,
        rounds:d.rounds.map(r=>({
          format:r.format,
          // Firebase Realtime Database collapses `null` entries out of arrays (reindexing
          // everything after them), so any unset yardage holes get written as 0 instead —
          // read paths treat 0 the same as "no data" for this field.
          course:{name:r.course?.name||"",par:r.course?.par||[],hcp:r.course?.hcp||[],slope:r.course?.slope||113,rating:r.course?.rating||(r.course?.par?.reduce((a,b)=>a+b,0)||72),...(r.course?.yardage?.some(y=>y)?{yardage:r.course.yardage.map(y=>y||0)}:{}),...((r.course?.teeName||r.course?.selectedTee?.name)?{teeName:r.course.teeName||r.course.selectedTee.name}:{})},
          ...(r.totalHoles?{totalHoles:r.totalHoles}:{}),
          ...(r.contests&&(r.contests.ld!=null||r.contests.ctp!=null)?{contests:{...(r.contests.ld!=null?{ld:r.contests.ld}:{}),...(r.contests.ctp!=null?{ctp:r.contests.ctp}:{})}}:{}),
          ...(r.pointValue!=null&&r.pointValue!==1?{pointValue:r.pointValue}:{}),
          ...(isWarmup(r)?{id:r.id,groups:r.groups||[]}:{}),
        })),
      });
    }
    await restrokeUnstarted(editedDays.map(d=>d.rounds), cupPlayers);
  };

  // Like saveAdminDays, but also reconciles cups/{cupId}/matches and .../scores:
  // deletes matches dropped by a round removal, and renumbers the ids of any
  // matches whose roundIdx shifted (match ids encode dayIdx+roundIdx), fixing
  // up companionId references that pointed at anything moved or deleted.
  const saveAdminRounds = async (editedDays) => {
    for (let di=0; di<editedDays.length; di++) {
      const d = editedDays[di];
      await set(ref(db,`cups/${cupId}/days/${di}`),{
        label:d.label,
        rounds:d.rounds.map(r=>({
          format:r.format,
          // Firebase Realtime Database collapses `null` entries out of arrays (reindexing
          // everything after them), so any unset yardage holes get written as 0 instead —
          // read paths treat 0 the same as "no data" for this field.
          course:{name:r.course?.name||"",par:r.course?.par||[],hcp:r.course?.hcp||[],slope:r.course?.slope||113,rating:r.course?.rating||(r.course?.par?.reduce((a,b)=>a+b,0)||72),...(r.course?.yardage?.some(y=>y)?{yardage:r.course.yardage.map(y=>y||0)}:{}),...((r.course?.teeName||r.course?.selectedTee?.name)?{teeName:r.course.teeName||r.course.selectedTee.name}:{})},
          ...(r.totalHoles?{totalHoles:r.totalHoles}:{}),
          ...(r.contests&&(r.contests.ld!=null||r.contests.ctp!=null)?{contests:{...(r.contests.ld!=null?{ld:r.contests.ld}:{}),...(r.contests.ctp!=null?{ctp:r.contests.ctp}:{})}}:{}),
          ...(r.pointValue!=null&&r.pointValue!==1?{pointValue:r.pointValue}:{}),
          ...(isWarmup(r)?{id:r.id,groups:r.groups||[]}:{}),
        })),
      });
    }

    const existingIds = new Set(days.flatMap(d=>d.matches.map(m=>`m${m.id}`)));
    const keptIds = new Set(editedDays.flatMap(d=>d.matches).map(m=>`m${m.id}`));

    const idMap = {}; // oldId -> newId, for matches whose roundIdx shifted
    for (let di=0; di<editedDays.length; di++) {
      for (const m of editedDays[di].matches) {
        const newId = (di+1)*1000 + ((m.roundIdx??0)+1)*100 + (m.id%100);
        if (newId !== m.id) idMap[m.id] = newId;
      }
    }
    const remapCompanion = (cid) => {
      if (cid == null) return null;
      if (idMap[cid] !== undefined) return idMap[cid];
      return keptIds.has(`m${cid}`) ? cid : null;
    };

    const updates = {};
    for (const id of existingIds) {
      if (!keptIds.has(id)) {
        updates[`cups/${cupId}/matches/${id}`] = null;
        updates[`cups/${cupId}/scores/${id}`] = null;
      }
    }
    for (let di=0; di<editedDays.length; di++) {
      for (const m of editedDays[di].matches) {
        const newId = (di+1)*1000 + ((m.roundIdx??0)+1)*100 + (m.id%100);
        const companionId = remapCompanion(m.companionId);
        if (newId !== m.id) {
          updates[`cups/${cupId}/matches/m${m.id}`] = null;
          updates[`cups/${cupId}/matches/m${newId}`] = {
            teeTime:m.teeTime||"", companionId, startHole:m.startHole||0,
            ...matchTeamFields(m),
            player1a:m.player1a||"", hcp1a:m.hcp1a||0,
            player1b:m.player1b||null, hcp1b:m.hcp1b||0,
            player2a:m.player2a||"", hcp2a:m.hcp2a||0,
            player2b:m.player2b||null, hcp2b:m.hcp2b||0,
          };
          if (m.scores?.some(s=>s!=null)) {
            updates[`cups/${cupId}/scores/m${m.id}`] = null;
            updates[`cups/${cupId}/scores/m${newId}`] = {
              scores:m.scores, hcp1a:m.hcp1a||0, hcp1b:m.hcp1b||0, hcp2a:m.hcp2a||0, hcp2b:m.hcp2b||0,
              ...(m.grossP1a?{grossP1a:m.grossP1a}:{}),
              ...(m.grossP1b?{grossP1b:m.grossP1b}:{}),
              ...(m.grossP2a?{grossP2a:m.grossP2a}:{}),
              ...(m.grossP2b?{grossP2b:m.grossP2b}:{}),
              ...(m.disputes?.length?{disputes:m.disputes}:{}),
            };
          }
        } else if (companionId !== (m.companionId??null)) {
          updates[`cups/${cupId}/matches/m${m.id}/companionId`] = companionId;
        }
      }
    }
    if (Object.keys(updates).length) await update(ref(db), updates);
  };

  // Which two teams a match is between. A two-team cup leaves these unset so its
  // matches keep resolving to the only pairing there is; past two teams the ids
  // are written explicitly.
  const matchTeamFields = m => {
    const t = getTeams(meta);
    if (t.length <= 2) return { teamA:m.teamA||null, teamB:m.teamB||null };
    const { a, b } = matchTeams(t, m);
    return { teamA:a.id, teamB:b.id };
  };

  const saveAdminMatchups = async (editedDays) => {
    const existingIds = new Set(days.flatMap(d=>d.matches.map(m=>`m${m.id}`)));
    const newIds = new Set(editedDays.flatMap(d=>d.matches.map(m=>`m${m.id}`)));
    for (const d of editedDays) {
      for (const m of d.matches) {
        await set(ref(db,`cups/${cupId}/matches/m${m.id}`),{
          teeTime:m.teeTime||"", companionId:m.companionId||null, startHole:m.startHole||0,
          ...matchTeamFields(m),
          player1a:m.player1a||"", hcp1a:m.hcp1a||0,
          player1b:m.player1b||null, hcp1b:m.hcp1b||0,
          player2a:m.player2a||"", hcp2a:m.hcp2a||0,
          player2b:m.player2b||null, hcp2b:m.hcp2b||0,
          ...(m.format?{format:m.format}:{}),
        });
      }
    }
    for (const id of existingIds) {
      if (!newIds.has(id)) await set(ref(db,`cups/${cupId}/matches/${id}`),null);
    }
  };

  const saveAdminAdmins = async (adminPlayers) => {
    await set(ref(db,`cups/${cupId}/meta/adminPlayers`), adminPlayers.length > 0 ? adminPlayers : null);
  };

  // Team edits rewrite the whole teams array, plus the legacy teamAName/teamBName
  // mirror for the first two, so saved cup lists and any older client still show
  // something sensible.
  const writeTeams = next => update(ref(db,`cups/${cupId}/meta`), teamsToMeta(next));

  const saveTeam = (idx, patch) =>
    writeTeams(getTeams(meta).map((t,i)=>{
      if (i!==idx) return t;
      const next = {...t, ...patch};
      // If the nickname was just the initials of the old name, keep it in step
      // with the new one instead of leaving a stale abbreviation behind.
      if (patch.name && !patch.short && t.short === autoShort(t.name, t.id))
        next.short = autoShort(patch.name, t.id);
      return next;
    }));

  const addTeam = () => {
    const cur = getTeams(meta);
    if (cur.length >= MAX_TEAMS) return;
    const id = TEAM_IDS.find(x=>!cur.some(t=>t.id===x));
    if (!id) return;
    const i = cur.length;
    // No explicit short — it derives from the name, and keeps deriving if the
    // organiser renames the team.
    return writeTeams([...cur,{id,name:DEFAULT_TEAM_NAMES[i],color:DEFAULT_TEAM_COLORS[i]}]);
  };

  // Removing a team would orphan anyone assigned to it, so make the admin move
  // them off it first rather than silently reassigning players or matches.
  const removeTeam = t => {
    const cur = getTeams(meta);
    if (cur.length <= 2) return;
    const nPlayers = cupPlayers.filter(p=>p.team===t.id).length;
    const nMatches = days.reduce((n,d)=>n+d.matches.filter(m=>m.teamA===t.id||m.teamB===t.id).length,0);
    if (nPlayers || nMatches) {
      window.alert(`${t.name} still has ${nPlayers} player${nPlayers===1?"":"s"} and ${nMatches} match${nMatches===1?"":"es"}. Move those to another team first, then remove it.`);
      return;
    }
    if (!window.confirm(`Remove ${t.name} from this cup?`)) return;
    return writeTeams(cur.filter(x=>x.id!==t.id));
  };

  const updateMatch = async (dayIdx,upd)=>{
    dirtyMatchIds.current.add(upd.id);
    setDays(ds=>ds.map((d,i)=>i!==dayIdx?d:{...d,matches:d.matches.map(m=>m.id===upd.id?upd:m)}));
    const path=`cups/${cupId}/scores/m${upd.id}`;
    const payload={scores:upd.scores,hcp1a:upd.hcp1a||0,hcp1b:upd.hcp1b||0,hcp2a:upd.hcp2a||0,hcp2b:upd.hcp2b||0};
    if (upd.grossP1a) payload.grossP1a=upd.grossP1a;
    if (upd.grossP1b) payload.grossP1b=upd.grossP1b;
    if (upd.grossP2a) payload.grossP2a=upd.grossP2a;
    if (upd.grossP2b) payload.grossP2b=upd.grossP2b;
    if (upd.disputes!==undefined) payload.disputes=upd.disputes||null;
    if (upd.extra?.length) payload.extra=upd.extra;
    if (upd.extraGrossA?.length) payload.extraGrossA=upd.extraGrossA;
    if (upd.extraGrossB?.length) payload.extraGrossB=upd.extraGrossB;
    try {
      await set(ref(db,path),payload);
      dirtyMatchIds.current.delete(upd.id);
    } catch {
      setOfflineQueue(prev=>{
        const q=[...prev.filter(x=>x.path!==path),{path,payload}];
        try{localStorage.setItem(`jr_queue_${cupId}`,JSON.stringify(q));}catch{}
        return q;
      });
    }
  };

  useEffect(()=>{
    const flush=async()=>{
      if (!offlineQueue.length) return;
      try {
        for (const item of offlineQueue) { await set(ref(db,item.path),item.payload); const mid=parseInt(item.path.split("/").pop().replace("m",""));if(!isNaN(mid))dirtyMatchIds.current.delete(mid); }
        setOfflineQueue([]); try{localStorage.removeItem(`jr_queue_${cupId}`);}catch{}
        setSyncStatus("synced"); setTimeout(()=>setSyncStatus(null),2500);
      } catch {}
    };
    window.addEventListener("online",flush);
    return ()=>window.removeEventListener("online",flush);
  },[offlineQueue,cupId]);

  // The cup's teams (2–4). Legacy cups have no meta.teams and fall back to the
  // old teamAName/teamBName pair — see utils/teams.js.
  const teams = getTeams(meta);
  const twoTeam = teams.length === 2;
  const cupSidesOf = m => cupSidesFor(teams, m);

  const { rows:teamRows, totalPoints, winner:winnerTeam, projWinner:projWinnerTeam, winTarget } =
    standings(days, teams);
  // teamRows is sorted by points; the head-to-head board wants each team by id.
  const ptsOf = id => teamRows.find(r=>r.team.id===id) || { actual:0, proj:0, ceiling:0 };
  // With 3+ teams there's no single number to win: each row says how far it is
  // behind the leader, and the leader shows CLINCHED once nobody can catch it.
  // Leader / behind / clinched only mean something once a score is in.
  const anyScore = days.some(d=>d.matches.some(m=>(m.scores||[]).some(v=>v!=null)));
  const gaps = teamRows.length>2&&anyScore ? leaderGaps(teamRows) : {};
  const teamColorOf = id => teams.find(t=>t.id===id)?.colorDisp || MUTED;
  const teamFillOf = id => teams.find(t=>t.id===id)?.fill || "#676C69";

  const totalMatches = days.reduce((s,d)=>s+d.matches.length,0);
  const doneMatches  = days.reduce((s,d)=>s+d.matches.filter(m=>["complete","halved"].includes(computeMatchStatus(m.scores,undefined,undefined,m.startHole||0,d.rounds?.[m.roundIdx??0]?.totalHoles||18).state)).length,0);
  const winner = winnerTeam?.name || null;
  const projWinner = projWinnerTeam?.name || null;
  // The same count Home shows (utils/board.js): a match missing a hole is still live.
  const liveCount = countLive(days);

  useEffect(()=>{
    if (winner&&!prevWinnerRef.current&&!confettiFired.current){
      confettiFired.current=true;
      confetti({particleCount:200,spread:120,origin:{y:0.35},colors:[winnerTeam?.fill||"var(--accent)",winnerTeam?.colorDisp||"var(--accent)","var(--accent)","#fff"]});
    }
    prevWinnerRef.current=winner;
  },[winner]);

  useEffect(()=>{
    if (!meta) return;
    let finishedNow=false;
    for (const day of days) for (const m of day.matches){
      const sides=cupSidesFor(getTeams(meta),m);
      const s=computeMatchStatus(m.scores,sides.teamAName,sides.teamBName,m.startHole||0,day.rounds?.[m.roundIdx??0]?.totalHoles||18);
      const prev=prevMatchStates.current[m.id];
      if (prev!==undefined&&prev==="live"&&(s.state==="complete"||s.state==="halved")){
        const color=s.state==="halved"?"var(--faint-c)":s.leader==="A"?sides.teamAColor:sides.teamBColor;
        setMatchCelebration({label:sentenceLabel(s.longLabel),sublabel:sentenceLabel(s.sublabel)||(s.state==="halved"?"0.5 pt each":"1 point"),color});
        if (celebTimer.current) clearTimeout(celebTimer.current);
        celebTimer.current=setTimeout(()=>setMatchCelebration(null),1500);
      }
      const done=st=>st==="complete"||st==="halved";
      if (prev!==undefined&&!done(prev)&&done(s.state)) finishedNow=true;
      prevMatchStates.current[m.id]=s.state;
    }
    // A match just finished: have the server send its notifications (and the
    // day's or cup's, if this was the one that decided them).
    if (finishedNow) notifyCup(cupId);
  },[days,meta]);

  // This phone's notification sign-up for the cup: "on", "off", or null (not asked yet).
  // A phone that said yes to notifications after signing in starts out signed up
  // for every cup it opens (see the effect below), so it isn't asked again here.
  const autoPush=()=>pushSupported&&pushPref(cupId)==null&&pushAllPref()==="on";
  const [pushState,setPushState]=useState(()=>!pushSupported?"off":autoPush()?"on":pushPref(cupId));
  const togglePush=async on=>{
    if (on) setPushState(await enablePush(user.uid,cupId).catch(()=>false)?"on":"off");
    else { await disablePush(user.uid,cupId); setPushState("off"); }
  };

  // On opening the cup, catch up on any notifications missed while every
  // scorer's phone was offline, and keep this phone's sign-up current.
  const canNotify = loaded&&!!meta&&(isMember||meta?.createdBy===user?.uid);
  useEffect(()=>{
    if (!canNotify) return;
    notifyCup(cupId);
    if (autoPush()) enablePush(user.uid,cupId).then(ok=>setPushState(ok?"on":"off")).catch(()=>{});
    else refreshPush(user.uid,cupId);
  },[canNotify,cupId]);

  useEffect(()=>{ try{if(currentPlayer)localStorage.setItem(`jr_player_${cupId}`,currentPlayer);else localStorage.removeItem(`jr_player_${cupId}`);}catch{} },[currentPlayer,cupId]);

  useEffect(()=>{ if(meta?.eventType==="live_match") setTab("matches"); },[meta?.eventType]);

  if (!meta||!loaded||isMember===null) {
    // Placeholder shapes of the header, tabs and match cards while the cup loads.
    const bone=(h,extra)=>({height:h,borderRadius:2,background:"var(--panel-f)",animation:"shimmer 1.4s ease-in-out infinite",...extra});
    return (
      <div style={{minHeight: "var(--page-h)", boxSizing: "border-box"}}><LiveBackground/>
        <div style={{padding:"16px 14px",display:"flex",alignItems:"center",gap:10}}><div style={bone(24,{width:24,borderRadius:2})}/><div style={bone(18,{width:160})}/></div>
        <div style={bone(92,{borderRadius:0})}/>
        <div style={{display:"flex",gap:6,padding:"8px"}}>{[0,1,2,3].map(i=><div key={i} style={bone(34,{flex:1})}/>)}</div>
        <div style={{padding:"8px 10px",display:"flex",flexDirection:"column",gap:8}}>{[0,1,2,3,4].map(i=><div key={i} style={bone(64)}/>)}</div>
      </div>
    );
  }

  if (!isMember && meta.createdBy!==user?.uid) {
    const submitJoin = async () => {
      setJoining(true); setJoinError("");
      try { await joinCup(user, joinCode, cupId); }
      catch (e) { setJoinError(e.message || "Something went wrong. Try again."); }
      finally { setJoining(false); }
    };
    return (
      <div style={{minHeight: "var(--page-h)", boxSizing: "border-box",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
        <LiveBackground/>
        <div style={{width:"100%",maxWidth:360,background:CARD,borderRadius:2,padding:24,textAlign:"center"}}>
          <div className="serif" style={{fontSize:22,color:TEXT,marginBottom:6}}>{meta.name}</div>
          <div style={{fontSize:12,color:MUTED,marginBottom:16}}>Enter the cup's invite code to join. The organiser can share it from the cup's admin page.</div>
          <input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==="Enter")submitJoin();}}
            placeholder="Invite code" autoCapitalize="characters"
            style={{width:"100%",padding:"12px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:16,textAlign:"center",outline:"none",boxSizing:"border-box"}}/>
          {joinError&&<div style={{fontSize:12,color:"var(--danger)",marginTop:8}}>{joinError}</div>}
          <button onClick={submitJoin} disabled={joining||!joinCode.trim()}
            style={{width:"100%",marginTop:12,padding:"12px",background:"var(--primary)",border:"none",borderRadius:2,color:"var(--on-primary)",fontWeight:700,fontSize:14,cursor:"pointer",opacity:joining||!joinCode.trim()?0.5:1}}>
            {joining?"Joining…":"Join cup"}
          </button>
          <button onClick={()=>nav("/")} style={{width:"100%",marginTop:10,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"}}>← Back to home</button>
        </div>
      </div>
    );
  }

  // Cup-wide chrome (gradients, tab accents) still needs a two-color bundle;
  // it uses the first two teams. Anything tied to a specific match uses
  // cupSidesOf(match) instead, so each match shows its own pairing's colors.
  const cup = cupSidesOf(null);

  // Admin goes with the player you're signed in as: the cup's admin list (the
  // creator's own player is added to it when the cup is made). Only a cup with
  // no list falls back to whoever created it.
  const adminList = meta.adminPlayers || [];
  const isAdmin = adminList.length ? adminList.includes(currentPlayer) : user?.uid===meta.createdBy;
  const allPlayers = days.flatMap(d=>d.matches.flatMap(m=>[m.player1a,m.player1b,m.player2a,m.player2b].filter(Boolean)));
  const uniquePlayers = cupPlayers.length>0 ? cupPlayers.map(p=>p.name) : [...new Set(allPlayers)];

  let autoDayIdx = -1;
  if (meta.startDate) {
    const start = new Date(meta.startDate + "T12:00:00");
    const today = new Date(); today.setHours(12,0,0,0);
    const dayOffset = Math.round((today - start) / 86400000);
    if (dayOffset >= 0 && dayOffset < days.length) autoDayIdx = dayOffset;
    else if (dayOffset < 0) autoDayIdx = 0;
    else autoDayIdx = days.length - 1;
  } else {
    // Fri/Sat/Sun heuristic for a 3-day cup — irrelevant (and out of range) for a
    // standalone 1-day match, so only trust it when it actually lands inside `days`.
    const dowToDay = {5:0,6:1,0:2};
    const dow = new Date().getDay();
    autoDayIdx = (dowToDay[dow]!==undefined && dowToDay[dow]<days.length) ? dowToDay[dow] : -1;
  }
  if (autoDayIdx===-1){let best=0;for(let i=0;i<days.length;i++)if(days[i]?.matches?.some(m=>m.scores.some(s=>s!==null)))best=i;autoDayIdx=best;}
  const boardDayIdx = boardDayOverride!==null?boardDayOverride:autoDayIdx;
  const boardDay = days[boardDayIdx];
  const playerMatch = currentPlayer?findPlayerMatch(days,currentPlayer,autoDayIdx):null;
  // My Match shows your own match; an admin can switch it to any match to score.
  const pickedMatch = isAdmin&&adminPick ? (()=>{ const [di,id]=adminPick.split(":").map(Number); return days[di]?.matches.some(x=>x.id===id)?{dayIdx:di,matchId:id}:null; })() : null;
  const shownMatch = pickedMatch || playerMatch;
  const canEdit = (dayIdx,matchId)=>{ if(isAdmin)return true; if(dayIdx!==autoDayIdx||!playerMatch)return false; return playerMatch.dayIdx===dayIdx&&playerMatch.matchId===matchId; };

  // Warmup groups mix teams, so each player shows their own team's color, and
  // anyone in the group (or an admin) can keep its scores.
  const playerColorOf = name => teamColorOf(cupPlayers.find(p=>p.name===name)?.team);
  const canScoreWarmup = group => isAdmin || (group?.players||[]).includes(currentPlayer);

  const openForScoring = (dayIdx,matchId)=>{
    const d=days[dayIdx]; const m=d?.matches.find(x=>x.id===matchId);
    if (m?.companionId) setActiveGroup({dayIdx,matchIds:[matchId,m.companionId]});
    else setActiveMatch({dayIdx,matchId});
  };
  openRef.current = openForScoring;

  // Login screen
  if (!currentPlayer) {
    return (
      <div style={{minHeight: "var(--page-h)", boxSizing: "border-box",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:20}}>
        <LiveBackground/>
        <div style={{width:"100%",maxWidth:360}}>
          <div style={{textAlign:"center",marginBottom:28}}>
            {meta.logoUrl
              ? <img src={meta.logoUrl} alt="logo" style={{height:60,objectFit:"contain",marginBottom:8}}/>
              : <div style={{marginBottom:8,display:"flex",justifyContent:"center"}}><DormieMark size={44}/></div>}
            <div className="serif" style={{fontSize:26,color:TEXT}}>{meta.name}</div>
            <div style={{fontSize:12,color:MUTED,marginTop:6,display:"flex",flexWrap:"wrap",justifyContent:"center",alignItems:"center",gap:4}}>
              {teams.map((t,i)=>(
                <span key={t.id}>
                  {i>0&&<span style={{color:MUTED}}>{twoTeam?" vs ":" · "}</span>}
                  <span style={{color:t.colorDisp,fontWeight:700}}>{t.name}</span>
                </span>
              ))}
            </div>
          </div>
          <div style={{background:CARD,borderRadius:2,padding:24}}>
            <div style={{fontSize:14,color:MUTED,marginBottom:12,textAlign:"center"}}>Who are you?</div>
            {(()=>{
              // The account's own name, if it matches a player, goes first.
              const norm=x=>(x||"").toLowerCase().replace(/[^a-z ]/g,"").trim();
              const acct=norm(user?.displayName);
              const acctParts=acct.split(/\s+/).filter(Boolean);
              const suggested=acct?uniquePlayers.find(n=>norm(n)===acct)||(acctParts.length>1?uniquePlayers.find(n=>acctParts.every(w=>norm(n).split(/\s+/).includes(w))):null):null;
              const q=norm(whoQuery);
              const shown=uniquePlayers.filter(n=>!q||norm(n).includes(q));
              const teamOfName=Object.fromEntries(cupPlayers.map(p=>[p.name,p.team]));
              const groups=[...teams.map(t=>({key:t.id,label:t.name,color:t.colorDisp,names:shown.filter(n=>teamOfName[n]===t.id)})),
                {key:"_",label:cupPlayers.length?"Other":null,names:shown.filter(n=>!teams.some(t=>t.id===teamOfName[n]))}].filter(g=>g.names.length);
              const btn=(name,hl)=>(
                <button key={name} onClick={()=>setCurrentPlayer(name)}
                  style={{minHeight:hl?52:44,padding:"0 12px",background:hl?"var(--primary)":"none",border:hl?"none":`1px solid ${BORDER}`,borderRadius:2,color:hl?"var(--on-primary)":TEXT,fontSize:15,fontWeight:hl?600:400,cursor:"pointer",textAlign:hl?"center":"left"}}>
                  {hl?`Continue as ${name}`:name}
                </button>
              );
              return (<>
                {suggested&&!q&&<div style={{display:"flex",flexDirection:"column",marginBottom:12}}>{btn(suggested,true)}</div>}
                {uniquePlayers.length>6&&(
                  <input value={whoQuery} onChange={e=>setWhoQuery(e.target.value)} placeholder="Search your name" aria-label="Search players"
                    style={{width:"100%",boxSizing:"border-box",minHeight:44,padding:"0 12px",marginBottom:12,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:16,outline:"none"}}/>
                )}
                {groups.map(g=>(
                  <div key={g.key} style={{marginBottom:12}}>
                    {g.label&&groups.length>0&&<div style={{fontSize:12,fontWeight:700,color:g.color||MUTED,marginBottom:6}}>{g.label}</div>}
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>{g.names.map(n=>btn(n,false))}</div>
                  </div>
                ))}
                {shown.length===0&&<div style={{fontSize:12,color:MUTED,textAlign:"center"}}>No player matches “{whoQuery}”.</div>}
              </>);
            })()}
            <button onClick={()=>nav("/")} style={{width:"100%",marginTop:16,minHeight:44,background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"}}>← Back to home</button>
          </div>
        </div>
      </div>
    );
  }

  const getCourse = (d, m) => {
    const ri = m?.roundIdx??0;
    return d?.rounds?.[ri]?.course || d?.course || {};
  };

  // Score entry screens
  if (activeWarmup){
    const round=days[activeWarmup.dayIdx]?.rounds?.[activeWarmup.roundIdx];
    const group=round?.groups?.[activeWarmup.groupIdx];
    if (round&&group) return <WarmupEntry round={round} group={group} scores={warmupScores[round.id]} teamColorOf={playerColorOf}
      onSaveHole={(hole,vals)=>saveWarmupHole(round.id,hole,vals)} onClose={()=>setActiveWarmup(null)}/>;
  }
  // After a group confirms a hole: if it's a contest hole in this round, ask
  // whether anyone in the group took the lead.
  const askContests = (dayIdx, ms, hole) => {
    const roundIdx = ms[0]?.roundIdx ?? 0;
    const round = days[dayIdx]?.rounds?.[roundIdx];
    // The next hole this group plays (shotgun starts wrap), if the round goes on.
    const start = ms[0]?.startHole || 0, total = round?.totalHoles || 18;
    const pos = (hole - start + 18) % 18;
    const nextHole = pos < total - 1 ? (hole + 1) % 18 : null;
    const nextTypes = nextHole == null ? [] : contestsOnHole(round, nextHole);
    setContestNext(nextTypes.length ? { dayIdx, roundIdx, hole: nextHole, types: nextTypes } : null);
    const types = contestsOnHole(round, hole);
    if (!types.length) return;
    const players = ms.flatMap(m => {
      const sides = cupSidesFor(teams, m);
      return [[m.player1a,sides.teamAId,sides.teamAColor],[m.player1b,sides.teamAId,sides.teamAColor],[m.player2a,sides.teamBId,sides.teamBColor],[m.player2b,sides.teamBId,sides.teamBColor]]
        .filter(([n])=>n).map(([name,team,color])=>({name,team,color}));
    });
    setContestAsk({ dayIdx, roundIdx, hole, types, players });
  };
  const submitContest = async (type, entry) => {
    const { dayIdx, roundIdx, hole } = contestAsk;
    await set(ref(db,`cups/${cupId}/contests/${contestKey(dayIdx,roundIdx,type)}`),{ type, dayIdx, roundIdx, hole, ...entry, at:Date.now() });
    notifyCup(cupId);
  };
  // The "did you beat it?" prompt first; any heads-up for the next hole after it.
  const contestPrompt = contestAsk ? (
    <ContestPrompt key={`${contestAsk.dayIdx}-${contestAsk.roundIdx}-${contestAsk.hole}`} hole={contestAsk.hole} types={contestAsk.types} players={contestAsk.players}
      current={Object.fromEntries(contestAsk.types.map(t=>[t,contests[contestKey(contestAsk.dayIdx,contestAsk.roundIdx,t)]]))}
      onSubmit={submitContest} onDone={()=>setContestAsk(null)}/>
  ) : contestNext ? (
    <ContestHeadsUp key={`next-${contestNext.hole}`} hole={contestNext.hole} types={contestNext.types} teams={teams}
      current={Object.fromEntries(contestNext.types.map(t=>[t,contests[contestKey(contestNext.dayIdx,contestNext.roundIdx,t)]]))}
      onDone={()=>setContestNext(null)}/>
  ) : null;

  if (activeGroup){
    const d=days[activeGroup.dayIdx];
    const groupMatches=activeGroup.matchIds.map(id=>d?.matches.find(x=>x.id===id)).filter(Boolean)
      .map(m=>({...m,totalHoles:d?.rounds?.[m.roundIdx??0]?.totalHoles||18}));
    if (groupMatches.length===2)
      return <><GroupHoleEntry matches={groupMatches} course={getCourse(d,groupMatches[0])} cups={groupMatches.map(cupSidesOf)} onSave={(mi,upd)=>updateMatch(activeGroup.dayIdx,upd)} onClose={()=>setActiveGroup(null)} onHoleConfirmed={h=>askContests(activeGroup.dayIdx,groupMatches,h)}/>{contestPrompt}</>;
  }
  if (activeMatch){
    const d=days[activeMatch.dayIdx]; const m=d?.matches.find(x=>x.id===activeMatch.matchId);
    if (m?.companionId){const companion=d.matches.find(x=>x.id===m.companionId);if(companion){
      const withHoles=[m,companion].map(x=>({...x,totalHoles:d?.rounds?.[x.roundIdx??0]?.totalHoles||18}));
      return <><GroupHoleEntry matches={withHoles} course={getCourse(d,m)} cups={withHoles.map(cupSidesOf)} onSave={(mi,upd)=>updateMatch(activeMatch.dayIdx,upd)} onClose={()=>setActiveMatch(null)} onHoleConfirmed={h=>askContests(activeMatch.dayIdx,withHoles,h)}/>{contestPrompt}</>;
    }}
    if (m) { const mRound=d?.rounds?.[m.roundIdx??0]; return <><HoleEntry match={{...m,format:m.format||mRound?.format||"",totalHoles:mRound?.totalHoles||18,allowExtraHoles:mRound?.allowExtraHoles||false}} isSingles={!m.player1b} course={getCourse(d,m)} cup={cupSidesOf(m)} onSave={upd=>updateMatch(activeMatch.dayIdx,upd)} onClose={()=>setActiveMatch(null)} onHoleConfirmed={h=>askContests(activeMatch.dayIdx,[m],h)}/>{contestPrompt}</>; }
  }

  // A tapped match's hole-by-hole card, shown right under it on Standings.
  const matchDetail=(boardDay,boardDayIdx,m)=>{
                  const r=boardDay.rounds?.[m.roundIdx??0];
                  const sides=cupSidesOf(m);
                  const st=computeMatchStatus(m.scores,sides.teamAShort,sides.teamBShort,m.startHole||0,r?.totalHoles||18,r?.pointValue||1,r?.allowExtraHoles||false,m.extra||[]);
                  const stColor={pending:MUTED,live:"var(--live)",complete:TEXT,halved:MUTED,extra:"var(--accent)",gap:"var(--warn)"}[st.state];
                  return (
                    <div style={{padding:"8px 12px 12px",animation:"fadeIn .18s ease-out"}}>
                      <div style={{marginBottom:8}}><HoleStrip match={m} teams={teams} round={r}/></div>
                      <HoleByHoleTable match={m} course={getCourse(boardDay,m)} totalHoles={r?.totalHoles||18}
                        teamAColor={sides.teamAColor} teamBColor={sides.teamBColorDisp}
                        longLabel={st.longLabel} sublabel={st.sublabel}
                        meta={[m.teeTime,(m.startHole||0)?`starts on hole ${(m.startHole||0)+1}`:null].filter(Boolean).join(" · ")}
                        statusColor={stColor}/>
                    </div>
                  );
                };

  // Standings filter applied to a day's matches.
  const liveOnDay=d=>countLive([d]);
  const filterDay=d=>{
    // Your own match is pinned above the board, so it isn't listed twice.
    d={...d,matches:d.matches.filter(m=>![m.player1a,m.player1b,m.player2a,m.player2b].includes(currentPlayer))};
    if (boardFilter==="all") return d;
    const keep=m=>{
      if (boardFilter==="live") return countLive([{...d,matches:[m]}])>0;
      const {a,b}=matchTeams(teams,m); return a.id===boardFilter||b.id===boardFilter;
    };
    return {...d,matches:d.matches.filter(keep)};
  };

  const navTabs=[
    ["scoreboard","Standings","board"],
    ["matches","My Match","flag"],
    ...(meta.eventType!=="live_match"?[["leaderboard","Scorecards","card"]]:[]),
  ];

  // The scoreboard, edge to edge in the team shades: name, points, then the
  // projected points (hidden before the first score and once the cup is
  // decided). Two teams: left vs right with the points to win in the middle.
  // Three or four: a segment each, ordered by points once scoring starts.
  const scorePanel = () => {
    if (meta.eventType==="live_match") return null;
    const showProj=anyScore&&!winnerTeam;
    const seg=(t,p,extra,align="left")=>(
      <div key={t.id} style={{flex:1,minWidth:0,background:t.fill,boxShadow:teamOutline(t.fill),color:t.onFill,padding:"8px 12px",display:"flex",flexDirection:"column",justifyContent:"space-between",alignItems:align==="right"?"flex-end":"flex-start",textAlign:align}}>
        <span style={{fontSize:13,fontWeight:500,lineHeight:1.2,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden",overflowWrap:"anywhere"}}>{t.name}</span>
        <span key={p.actual} style={{fontSize:teams.length>2?"clamp(22px, 7vw, 28px)":32,fontWeight:700,lineHeight:1.1,animation:"pop .45s ease-out"}}>{fmtPts(p.actual)}</span>
        {extra&&<span style={{fontSize:12,fontWeight:500}}>{extra}</span>}
      </div>
    );
    if (twoTeam) {
      const [a,b]=teams, pa=ptsOf(a.id), pb=ptsOf(b.id);
      return (
        <div className="fw-board" style={{display:"flex",minHeight:88,background:"var(--card)"}}>
          {seg(a,pa,showProj?`Proj ${fmtPts(pa.proj)}`:null)}
          <div style={{flexShrink:0,width:92,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:2,padding:"4px",textAlign:"center"}}>
            {winner?<span style={{fontSize:14,fontWeight:600,color:TEXT}}>Final</span>:<>
              <span style={{fontSize:20,fontWeight:700,color:TEXT}}>{fmtPts(winTarget)}</span>
              <span style={{fontSize:12,color:MUTED}}>to win</span>
            </>}
          </div>
          {seg(b,pb,showProj?`Proj ${fmtPts(pb.proj)}`:null,"right")}
        </div>
      );
    }
    const rows=anyScore?teamRows:teams.map(t=>teamRows.find(r=>r.team.id===t.id));
    return (
      <div className="fw-board" style={{display:"flex",minHeight:80}}>
        {rows.map(r=>{
          const extra=gaps[r.team.id]?.clinched?"Clinched":showProj?`Proj ${fmtPts(r.proj)}`:null;
          return seg(r.team,r,extra);
        })}
      </div>
    );
  };

  // Your team's real color, for the initials button.
  const playerTeamFill=(()=>{
    const p=cupPlayers.find(x=>x.name===currentPlayer);
    const t=p&&teams.find(x=>x.id===p.team);
    if (t) return t.fill;
    for(const d of days)for(const m of d.matches){
      const sd=cupSidesOf(m);
      if([m.player1a,m.player1b].includes(currentPlayer))return sd.teamAColor;
      if([m.player2a,m.player2b].includes(currentPlayer))return sd.teamBColor;
    }
    return "var(--halved)";
  })();
  const playerTeamColor=(()=>{
    const p=cupPlayers.find(x=>x.name===currentPlayer);
    if (p) return teams.find(t=>t.id===p.team)?.colorDisp || MUTED;
    for(const d of days)for(const m of d.matches){
      const sides=cupSidesOf(m);
      if([m.player1a,m.player1b].includes(currentPlayer))return sides.teamAColor;
      if([m.player2a,m.player2b].includes(currentPlayer))return sides.teamBColor;
    }
    return MUTED;
  })();


  return (
    <div style={{minHeight: "var(--page-h)", boxSizing: "border-box",color:TEXT,paddingBottom:60,fontFamily:"var(--sans)"}}>
      <LiveBackground/>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}@keyframes celebFade{to{opacity:0;pointer-events:none}}*{box-sizing:border-box;margin:0;padding:0}`}</style>

      {matchCelebration&&(
        <div style={{position:"fixed",inset:0,zIndex:1000,background:matchCelebration.color,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",animation:"celebFade 0.3s ease 1.2s forwards",pointerEvents:"none"}}>
          <div style={{fontSize:42,fontWeight:700,color:"#fff",textAlign:"center",padding:"0 20px"}}>{matchCelebration.label}</div>
          <div style={{fontSize:24,color:"rgba(255,255,255,0.85)",marginTop:10}}>{matchCelebration.sublabel}</div>
        </div>
      )}

      {/* Header: one row (back, cup name, live count, your initials). On a desktop
          the section tabs sit right under it, in the same place on every screen. */}
      <header style={{background:BG,borderBottom:`1px solid ${BORDER}`,position:"sticky",top:"env(safe-area-inset-top)",zIndex:100}}>
        <div style={{display:"flex",alignItems:"center",gap:4,height:52,padding:"0 4px"}}>
          {/* The iOS app has no browser back button, so give a way out to the cup list. */}
          <button onClick={()=>nav("/")} aria-label="All cups" style={{background:"none",border:"none",color:TEXT,fontSize:26,lineHeight:1,cursor:"pointer",padding:0,minWidth:44,minHeight:44,display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>‹</button>
          {/* The cup's logo, 32px and uncropped; the Dormie mark when it has none. It
              never shrinks: a long cup name is cut short first. */}
          <span style={{width:32,height:32,flexShrink:0,display:"inline-flex",alignItems:"center",justifyContent:"center",marginRight:8}}>
            {meta.logoUrl&&!logoFailed
              ?<img src={meta.logoUrl} alt="" width={32} height={32} decoding="async" onError={()=>setLogoFailed(true)} style={{width:32,height:32,objectFit:"contain",display:"block"}}/>
              :<DormieMark size={32}/>}
          </span>
          <div style={{flex:1,minWidth:0,display:"flex",alignItems:"baseline",gap:8}}>
            <h1 className="serif" style={{margin:0,fontSize:18,color:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",minWidth:0}}>{meta.name}</h1>
            {liveCount>0&&<span style={{fontSize:12,fontWeight:500,color:"var(--live)",whiteSpace:"nowrap",flexShrink:0,display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:7,height:7,borderRadius:"50%",background:"var(--live)",animation:"pulse 2s infinite"}}/>{liveCount} live</span>}
          </div>
          {offlineQueue.length>0&&<div title="Scores waiting to sync" style={{fontSize:12,color:"var(--warn)",fontWeight:600,display:"inline-flex",alignItems:"center",gap:2}}><Icon name="bolt" size={12}/>{offlineQueue.length}</div>}
          {syncStatus==="synced"&&<div aria-label="Synced" style={{color:"var(--live)",display:"flex"}}><Icon name="check" size={14}/></div>}
          <button onClick={()=>setAcctOpen(o=>!o)} aria-label={`${currentPlayer}: account menu`} aria-expanded={acctOpen}
            style={{minWidth:44,minHeight:44,background:"none",border:"none",padding:0,cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
            <span style={{width:34,height:34,borderRadius:"50%",background:"none",color:TEXT,boxShadow:`inset 0 0 0 1.5px ${teamInk(playerTeamFill)}${tab==="admin"?", 0 0 0 2px var(--accent)":""}`,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:600}}>{initialsOf(currentPlayer)}</span>
          </button>
        </div>
        <nav className="tabs-top" aria-label="Cup sections" style={{justifyContent:"center",gap:8}}>
          {navTabs.map(([key,label])=>(
            <button key={key} onClick={()=>setTab(key)} aria-current={tab===key?"page":undefined}
              style={{minHeight:44,padding:"0 16px",background:"none",border:"none",borderBottom:`2px solid ${tab===key?TEXT:"transparent"}`,color:tab===key?TEXT:MUTED,fontSize:15,fontWeight:tab===key?600:400,cursor:"pointer"}}>{label}</button>
          ))}
        </nav>
        {acctOpen&&(
          <div onClick={()=>setAcctOpen(false)} style={{position:"fixed",inset:0,zIndex:290}}>
            <div onClick={e=>e.stopPropagation()} role="menu" style={{position:"fixed",top:"calc(env(safe-area-inset-top) + 52px)",right:"max(8px, calc((100vw - 1200px) / 2 + 8px))",minWidth:240,background:CARD,borderRadius:2,overflow:"hidden"}}>
              <div style={{padding:"10px 16px",fontSize:12,color:MUTED,borderBottom:`1px solid ${BORDER}`}}>Signed in as <b style={{color:TEXT}}>{currentPlayer}</b></div>
              {[
                {label:"Switch player",on:()=>setCurrentPlayer("")},
                pushSupported&&{label:pushState==="on"?"Turn off notifications":"Turn on notifications",on:()=>togglePush(pushState!=="on")},
                isAdmin&&{label:tab==="admin"?"Back to standings":"Cup settings",on:()=>{setTab(tab==="admin"?"scoreboard":"admin");setAdminSection(null);}},
              ].filter(Boolean).map((it,i)=>(
                <button key={i} role="menuitem" onClick={()=>{setAcctOpen(false);it.on();}}
                  style={{display:"block",width:"100%",minHeight:48,padding:"0 16px",textAlign:"left",background:"none",border:"none",borderTop:i?`1px solid ${BORDER}`:"none",color:TEXT,fontSize:14,fontWeight:600,cursor:"pointer"}}>{it.label}</button>
              ))}
            </div>
          </div>
        )}

      </header>

      {winner&&<div style={{padding:"10px 12px",borderBottom:`1px solid ${BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:16,fontWeight:600,color:TEXT}}><span style={{color:"var(--accent)",display:"flex"}}><Icon name="trophy" size={18}/></span>{meta.eventType==="live_match"?"Match":"Cup"} winner: {winner}</div>}

      {/* One-time offer of notifications, until this phone says yes or no
          (the account menu changes it later). */}
      {pushSupported&&pushState===null&&(
        <div style={{display:"flex",alignItems:"center",gap:8,margin:"12px 12px 0",padding:"8px 8px 8px 12px",borderRadius:2,background:"var(--card)"}}>
          <div style={{flex:1,fontSize:13,color:TEXT,lineHeight:1.35}}>Get notified as each match finishes, with standings at the end of every day.</div>
          <button onClick={()=>togglePush(true)} style={{minHeight:40,fontSize:13,fontWeight:700,padding:"0 12px",background:"var(--primary)",border:"none",borderRadius:2,color:"var(--on-primary)",cursor:"pointer",whiteSpace:"nowrap"}}>Turn on</button>
          <button onClick={()=>togglePush(false)} aria-label="No thanks" style={{minWidth:40,minHeight:40,fontSize:14,background:"none",border:"none",color:MUTED,cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center"}}><Icon name="close" size={16}/></button>
        </div>
      )}

      {/* The scoreboard: full width, one joined strip in the team colors. */}
      {scorePanel()}
        {/* Live match status bar */}
        {meta.eventType==="live_match"&&(()=>{
          const lm=days[0]?.matches[0];
          const lmRound=days[0]?.rounds?.[lm?.roundIdx??0];
          const st=lm?computeMatchStatus(lm.scores,cup.teamAShort,cup.teamBShort,lm.startHole||0,lmRound?.totalHoles||18,lmRound?.pointValue||1,lmRound?.allowExtraHoles||false,lm.extra||[]):null;
          return (
            <div style={{display:"flex",alignItems:"stretch"}}>
              <div style={{flex:1,background:cup.teamAColor,padding:"8px 10px",minWidth:0}}>
                <div style={{fontSize:12,fontWeight:700,color:`${contrastText(cup.teamAColor)}cc`,lineHeight:1.2,wordBreak:"break-word"}}>{cup.teamAName}</div>
              </div>
              <div style={{background:"var(--panel-c)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"6px 10px",borderLeft:`1px solid ${BORDER}`,borderRight:`1px solid ${BORDER}`,flexShrink:0,minWidth:80}}>
                {!st||st.state==="pending"?<div style={{fontSize:12,color:"var(--muted)"}}>Not started</div>:null}
                {st?.state==="live"&&<><div style={{fontSize:12,color:"var(--muted)"}}>Thru {st.holesPlayed}</div><div style={{fontSize:20,fontWeight:700,color:"#fff",lineHeight:1}}>{!st.leader?"Tied":`${st.up} up`}</div><div style={{width:5,height:5,borderRadius:"50%",background:"var(--live)",marginTop:3,animation:"pulse 1.5s infinite"}}/></>}
                {st?.state==="complete"&&<><div style={{fontSize:12,color:"var(--accent)",fontWeight:700}}>Win</div><div style={{fontSize:14,fontWeight:700,color:"#fff"}}>{st.sublabel}</div></>}
                {st?.state==="halved"&&<div style={{fontSize:12,fontWeight:700,color:"var(--muted-b)"}}>Halved</div>}
                {st?.state==="extra"&&<><div style={{fontSize:12,color:"var(--accent)",fontWeight:700}}>Playoff</div><div style={{fontSize:12,fontWeight:700,color:"#fff"}}>{st.sublabel}</div></>}
              </div>
              <div style={{flex:1,background:cup.teamBColor,padding:"8px 10px",minWidth:0,textAlign:"right"}}>
                <div style={{fontSize:12,fontWeight:700,color:`${contrastText(cup.teamBColor)}cc`,lineHeight:1.2,wordBreak:"break-word"}}>{cup.teamBName}</div>
              </div>
            </div>
          );
        })()}

      {/* Phones: the same tabs in a bar fixed to the bottom, in thumb reach. */}
      <nav className="tabs-bottom" aria-label="Cup sections" style={{position:"fixed",left:0,right:0,bottom:0,maxWidth:1200,margin:"0 auto",zIndex:150,background:BG,borderTop:`1px solid ${BORDER}`,paddingBottom:"env(safe-area-inset-bottom)"}}>
        {navTabs.map(([key,label,icon])=>(
          <button key={key} onClick={()=>{setTab(key);window.scrollTo({top:0});}} aria-current={tab===key?"page":undefined}
            style={{flex:1,minHeight:56,background:"none",border:"none",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,color:tab===key?TEXT:MUTED,fontSize:12,fontWeight:tab===key?600:400}}>
            <Icon name={icon} size={20} strokeWidth={tab===key?2.4:2}/>{label}
          </button>
        ))}
      </nav>

      <div key={tab} className="tab-body fw-col" style={{padding:"12px 12px 0",animation:"fadeIn .18s ease-out"}}>

        {/* SCOREBOARD TAB */}
        {tab==="scoreboard"&&(
          <div>
            {/* Days: centered, about 280px, an underline on the day shown. */}
            {days.length>1&&<div role="tablist" style={{display:"flex",margin:"-12px -12px 12px",borderBottom:`1px solid ${BORDER}`}}>
              {days.map((d,i)=>(
                <button key={i} role="tab" aria-selected={boardDayIdx===i} onClick={()=>setBoardDayOverride(i)}
                  style={{flex:1,height:44,minHeight:44,background:"none",border:"none",borderBottom:`2px solid ${boardDayIdx===i?TEXT:"transparent"}`,marginBottom:-1,color:boardDayIdx===i?TEXT:MUTED,fontWeight:boardDayIdx===i?600:400,fontSize:14,cursor:"pointer",padding:0}}>
                  {dayName(d.label)||`Day ${i+1}`}
                </button>
              ))}
            </div>}
            {boardDay&&(
              <DayBlock day={boardDay} dayIdx={boardDayIdx} contests={contests} teams={teams}
                onOpen={mid=>setExpandedMatch(x=>x===mid?null:mid)}
                expandedId={expandedMatch}
                renderDetail={m=>matchDetail(boardDay,boardDayIdx,m)}
                warmupScores={warmupScores} teamColorOf={playerColorOf} canScoreWarmup={canScoreWarmup}
                onOpenWarmup={(ri,gi)=>setActiveWarmup({dayIdx:boardDayIdx,roundIdx:ri,groupIdx:gi})}/>
            )}
          </div>
        )}

        {/* MY MATCH TAB */}
        {tab==="matches"&&(
          <div>
            {/* Admins score any match from here: pick it, then enter scores as usual. */}
            {isAdmin&&(
              <div style={{background:CARD,borderRadius:2,padding:"10px 12px",marginBottom:12}}>
                <div style={{fontSize:13,color:MUTED,marginBottom:6}}>Admin: choose a match to score</div>
                <select value={pickedMatch?adminPick:""} onChange={e=>setAdminPick(e.target.value||null)}
                  style={{width:"100%",minHeight:44,padding:"0 10px",background:"var(--bg)",border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:15,outline:"none"}}>
                  <option value="">{playerMatch?"My match":"Choose a match…"}</option>
                  {days.map((d,di)=>d.matches.length>0&&(
                    <optgroup key={di} label={d.label||`Day ${di+1}`}>
                      {[...d.matches].sort((a,b)=>(a.roundIdx??0)-(b.roundIdx??0)||teeMinutes(a.teeTime)-teeMinutes(b.teeTime)).map(m=>(
                        <option key={m.id} value={`${di}:${m.id}`}>{m.teeTime?`${m.teeTime} · `:""}{[m.player1a,m.player1b].filter(Boolean).join(" & ")||"TBD"} vs {[m.player2a,m.player2b].filter(Boolean).join(" & ")||"TBD"}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}
            {!shownMatch?(
              <div style={{textAlign:"center",padding:"40px 20px",color:MUTED,fontSize:15}}>{isAdmin?"Choose a match above to enter its scores.":"You aren't in a match today."}</div>
            ):(() => {
              // Your matches that day in tee-time order (two on a 36-hole day), or the
              // one an admin picked. Each: the same row as Standings, larger, its
              // hole-by-hole strip, and one Score button.
              const d=days[shownMatch.dayIdx];
              const mineHere=pickedMatch?[d?.matches.find(x=>x.id===shownMatch.matchId)].filter(Boolean)
                :(d?.matches||[]).filter(x=>[x.player1a,x.player1b,x.player2a,x.player2b].includes(currentPlayer)).sort((x,y)=>teeMinutes(x.teeTime)-teeMinutes(y.teeTime));
              if (!mineHere.length) return null;
              return (
                <div>
                  <h2 className="serif" style={{fontSize:22,color:TEXT,margin:"4px 2px 12px",textAlign:"center"}}>{dayName(d.label)||`Day ${shownMatch.dayIdx+1}`}</h2>
                  {mineHere.map(m=>{
                    const round=d.rounds?.[m.roundIdx??0];
                    const st=computeMatchStatus(m.scores,"A","B",m.startHole||0,round?.totalHoles||18,round?.pointValue||1,round?.allowExtraHoles||false,m.extra||[]);
                    const companion=m.companionId?d.matches.find(x=>x.id===m.companionId):null;
                    const label=st.state==="pending"?"Start scoring":["complete","halved"].includes(st.state)?"Open scorecard":"Enter scores";
                    const done=["complete","halved"].includes(st.state);
                    // Header line, the same row as Standings, the hole strip, one button;
                    // edge to edge between 1px lines.
                    return (
                      <div key={m.id} style={{margin:"0 -12px 16px",borderTop:`1px solid ${BORDER}`,borderBottom:`1px solid ${BORDER}`}}>
                        <div style={{display:"flex",justifyContent:"space-between",gap:8,padding:"10px 12px 8px",fontSize:13,color:MUTED,borderBottom:`1px solid ${BORDER}`}}>
                          <span>{d.rounds?.length>1?`Round ${(m.roundIdx??0)+1} · `:""}{formatShort(m.format||round?.format)||"Match"}</span>
                          <span style={{whiteSpace:"nowrap"}}>{m.teeTime?clockTime(m.teeTime):""}{companion?` · with ${shortName(companion.player1a)} v ${shortName(companion.player2a)}`:""}</span>
                        </div>
                        <MatchRow match={m} teams={teams} canEdit={false} round={round} teeLabel divider={false}/>
                        <div style={{padding:"10px 12px"}}><HoleStrip match={m} teams={teams} round={round}/></div>
                        <div style={{padding:"0 12px 12px"}}>
                          <button onClick={()=>openForScoring(shownMatch.dayIdx,m.id)}
                            style={{display:"block",width:"100%",minHeight:52,background:done?"none":"var(--primary)",border:done?`1px solid ${TEXT}`:"none",borderRadius:2,color:done?TEXT:"var(--on-primary)",fontWeight:600,fontSize:16,cursor:"pointer"}}>
                            {label}{companion?" for the group":""}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {meta.eventType!=="live_match"&&<div style={{textAlign:"center",fontSize:13,color:MUTED}}>{doneMatches} of {totalMatches} matches complete</div>}
                  {meta.eventType==="live_match"&&meta.inviteCode&&(()=>{
                    const joinUrl=`https://dormie-golf.vercel.app/join/${meta.inviteCode}`;
                    return (
                      <div style={{background:CARD,borderRadius:2,padding:16,marginTop:4}}>
                        <div style={{fontSize:12,color:MUTED,marginBottom:10}}>Share with spectators</div>
                        <CopyField value={joinUrl} title={meta.name}/>
                        {(()=>{
                          const watchUrl=`https://dormie-golf.vercel.app/watch/${cupId}`;
                          return (
                            <div style={{marginTop:14,paddingTop:14,borderTop:`1px solid ${BORDER}`}}>
                              <div style={{fontSize:12,color:MUTED,marginBottom:8}}>View-only link · no sign-in needed</div>
                              <CopyField value={watchUrl} title={meta.name}/>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}
                </div>
              );
            })()}
          </div>
        )}

        {/* ADMIN TAB */}
        {tab==="admin"&&isAdmin&&(
          <div>
            {adminSection===null&&(<>
              <SetupChecklist days={days} teams={teams} cupPlayers={cupPlayers} meta={meta} onOpen={setAdminSection}/>
              {/* Logo */}
              <div style={{background:CARD,borderRadius:2,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,marginBottom:10}}>Cup logo</div>
                <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:10}}>
                  <div style={{width:56,height:56,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0}}>
                    {meta.logoUrl?<img src={meta.logoUrl} alt="logo" style={{width:"100%",height:"100%",objectFit:"contain"}}/>:<DormieMark size={40}/>}
                  </div>
                  <div style={{flex:1,minWidth:0}}>
                    <label style={{display:"block",width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer",textAlign:"center",marginBottom:6}}>
                      <Icon name="upload" size={14} style={{verticalAlign:"-2px",marginRight:6}}/>Upload image
                      <input type="file" accept="image/*" style={{display:"none"}} onChange={async e=>{
                        const file=e.target.files?.[0]; if(!file) return;
                        const reader=new FileReader();
                        reader.onload=async ev=>{ await update(ref(db,`cups/${cupId}/meta`),{logoUrl:ev.target.result}); };
                        reader.readAsDataURL(file);
                      }}/>
                    </label>
                    <input placeholder="…or paste image URL" defaultValue={meta.logoUrl?.startsWith("http")?meta.logoUrl:""}
                      onBlur={async e=>{const v=e.target.value.trim();if(v)await update(ref(db,`cups/${cupId}/meta`),{logoUrl:v});}}
                      style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,outline:"none"}}/>
                  </div>
                </div>
                {meta.logoUrl&&<button onClick={async()=>await update(ref(db,`cups/${cupId}/meta`),{logoUrl:null})} style={{fontSize:12,background:"none",border:"none",color:"var(--danger)",cursor:"pointer",padding:0}}>Remove logo</button>}
              </div>

              {/* Invite code + link + QR */}
              {meta.inviteCode && (() => {
                const joinUrl = `https://dormie-golf.vercel.app/join/${meta.inviteCode}`;
                return (
                  <div style={{background:CARD,borderRadius:2,padding:16,marginBottom:12}}>
                    <div style={{fontSize:12,color:MUTED,marginBottom:8}}>Invite</div>
                    {/* Code display */}
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                      <div style={{flex:1,padding:"12px 14px",background:CARD2,borderRadius:2,fontSize:24,fontWeight:700,color:"var(--accent)",textAlign:"center"}}>{meta.inviteCode}</div>
                      <button onClick={()=>navigator.clipboard?.writeText(meta.inviteCode)} style={{padding:"12px 14px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:"var(--accent)",fontSize:12,cursor:"pointer",fontWeight:700}}>Code</button>
                    </div>
                    {/* Share link */}
                    <div style={{marginBottom:12}}><CopyField value={joinUrl} title={`Join ${meta.name}`}/></div>
                    {/* QR code */}
                    <div style={{display:"flex",justifyContent:"center",padding:"12px 0 4px"}}>
                      <div style={{background:"#fff",borderRadius:2,padding:10,display:"inline-block"}}>
                        <QRCodeSVG value={joinUrl} size={160} bgColor="#ffffff" fgColor="var(--bg)" level="M"/>
                      </div>
                    </div>
                    <div style={{fontSize:12,color:MUTED,textAlign:"center",marginTop:8}}>Scan to join or share the link</div>
                  </div>
                );
              })()}

              {/* Cup Settings */}
              <div style={{background:CARD,borderRadius:2,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,marginBottom:12}}>Teams</div>
                {teams.map((t,ti)=>(
                  <div key={t.id} style={{marginBottom:16,paddingBottom:16,borderBottom:`1px solid ${BORDER}`}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                      <div style={{width:12,height:12,borderRadius:"50%",background:t.color,flexShrink:0}}/>
                      <div style={{fontSize:12,color:MUTED,flex:1}}>Team {ti+1}</div>
                      {teams.length>2&&(
                        <button onClick={()=>removeTeam(t)} title="Remove this team"
                          style={{background:"none",border:"none",color:"var(--danger)",cursor:"pointer",fontSize:16,lineHeight:1,padding:0}}>×</button>
                      )}
                    </div>
                    <div style={{display:"flex",gap:8,marginBottom:10}}>
                      <div style={{flex:2}}>
                        <div style={{fontSize:12,color:MUTED,marginBottom:4,fontWeight:700}}>Full name</div>
                        <input defaultValue={t.name}
                          onBlur={e=>saveTeam(ti,{name:e.target.value.trim()||t.name})}
                          style={{width:"100%",padding:"7px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                      </div>
                      <div style={{flex:1}}>
                        <div style={{fontSize:12,color:MUTED,marginBottom:4,fontWeight:700}}>Nickname</div>
                        <input defaultValue={t.short} maxLength={8} placeholder="auto"
                          onBlur={e=>saveTeam(ti,{short:e.target.value.trim()||autoShort(t.name,t.id)})}
                          style={{width:"100%",padding:"7px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontWeight:700}}/>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                      {["#C8102E","#E53935","#1565C0","#003087","#1B5E20","#2E7D32","#E65100","#F57F17","#4A148C","#880E4F","#006064","#212121"].map(color=>(
                        <button key={color} onClick={()=>saveTeam(ti,{color})}
                          style={{width:28,height:28,background:color,border:t.color===color?`3px solid var(--accent)`:"3px solid transparent",borderRadius:2,cursor:"pointer",flexShrink:0}}/>
                      ))}
                      <label style={{display:"flex",alignItems:"center",gap:4,cursor:"pointer",fontSize:12,color:MUTED}}>
                        <input type="color" value={t.color} onChange={e=>saveTeam(ti,{color:e.target.value})}
                          style={{width:28,height:28,border:"none",background:"none",cursor:"pointer",padding:0,borderRadius:2}}/>
                        custom
                      </label>
                    </div>
                  </div>
                ))}
                {teams.length<MAX_TEAMS&&(
                  <button onClick={addTeam}
                    style={{width:"100%",marginBottom:16,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:2,color:MUTED,fontSize:12,cursor:"pointer"}}>
                    + Add team
                  </button>
                )}
                <div style={{marginBottom:16}}>
                  <div style={{fontSize:12,color:MUTED,marginBottom:6,fontWeight:700}}>First round date</div>
                  <div style={{fontSize:12,color:MUTED,marginBottom:8,lineHeight:1.4}}>Day 1 of the cup. The app uses this to show the right day's scoreboard automatically.</div>
                  <input type="date" value={meta.startDate||""} onChange={async e=>await update(ref(db,`cups/${cupId}/meta`),{startDate:e.target.value||null})}
                    style={{padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:14,outline:"none",width:"100%",boxSizing:"border-box"}}/>
                </div>
              </div>

              {/* Admin sections grid */}
              <div style={{background:CARD,borderRadius:2,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,marginBottom:12}}>Manage cup</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {[
                    {label:"Players & handicaps",icon:"users",key:"players"},
                    {label:"Courses",icon:"course",key:"courses"},
                    {label:"Rounds",icon:"calendar",key:"rounds"},
                    {label:"Matchups",icon:"pairs",key:"matchups"},
                    {label:"Scores",icon:"edit",key:"scores"},
                    {label:"Admins",icon:"lock",key:"admins"},
                  ].map(({label,icon,key})=>(
                    <button key={key} onClick={()=>setAdminSection(key)}
                      style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6,padding:"14px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:2,color:TEXT,fontSize:12,fontWeight:600,cursor:"pointer",textAlign:"center"}}>
                      <span style={{color:"var(--accent)",display:"flex"}}><Icon name={icon} size={22}/></span>
                      <span style={{fontSize:12,color:MUTED,lineHeight:1.2}}>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Match score reset: destructive, so it stays folded away until asked for. */}
              <details style={{background:CARD,border:`1px solid color-mix(in srgb, var(--danger) 33%, transparent)`,borderRadius:2,padding:"0 16px",marginBottom:12}}>
                <summary style={{minHeight:44,display:"flex",alignItems:"center",cursor:"pointer",fontSize:12,color:"var(--danger)",fontWeight:700,listStyle:"none",gap:6}}><Icon name="warn" size={14}/>Danger zone · reset scores <span style={{marginLeft:"auto",color:MUTED,fontWeight:400}}>Show</span></summary>
                <div style={{paddingBottom:16}}>
                <div style={{fontSize:12,color:MUTED,marginBottom:10}}>Resetting clears a match's scores for everyone. It can't be undone.</div>
                {days.map((day,di)=>(
                  <div key={di} style={{marginBottom:di<days.length-1?12:0}}>
                    {days.length>1&&<div style={{fontSize:12,color:MUTED,marginBottom:6}}>{day.label}</div>}
                    {(day.rounds||[]).filter(isWarmup).flatMap(r=>(r.groups||[]).map((g,gi)=>(
                      <div key={`${r.id}-${gi}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${BORDER}`}}>
                        <div style={{fontSize:12,color:TEXT}}>Warmup{g.teeTime?` ${g.teeTime}`:""} · {(g.players||[]).map(n=>n.split(" ")[0]).join(", ")}</div>
                        <button onClick={async()=>{if(!confirm(`Reset warmup scores for this group?`))return;await update(ref(db,`cups/${cupId}/warmupScores/${r.id}`),Object.fromEntries((g.players||[]).map(n=>[warmupKey(n),null])));}}
                          style={{padding:"3px 8px",background:"none",border:"1px solid var(--danger)",borderRadius:2,color:"var(--danger)",fontSize:12,cursor:"pointer",flexShrink:0,marginLeft:8}}>
                          Reset
                        </button>
                      </div>
                    )))}
                    {day.matches.map(m=>(
                      <div key={m.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${BORDER}`}}>
                        <div style={{fontSize:12,color:TEXT}}>{m.player1a}{m.player1b?` & ${m.player1b}`:""} vs {m.player2a}{m.player2b?` & ${m.player2b}`:""}</div>
                        <button onClick={async()=>{if(!confirm(`Reset scores for this match?`))return;await set(ref(db,`cups/${cupId}/scores/m${m.id}`),null);}}
                          style={{padding:"3px 8px",background:"none",border:"1px solid var(--danger)",borderRadius:2,color:"var(--danger)",fontSize:12,cursor:"pointer",flexShrink:0,marginLeft:8}}>
                          Reset
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
                </div>
              </details>
            </>)}

            {adminSection==="players"&&(
              <AdminPlayers initPlayers={cupPlayers} teams={teams}
                onSave={saveAdminPlayers} onBack={()=>setAdminSection(null)}/>
            )}
            {adminSection==="courses"&&(
              <AdminCourses initDays={days} onSave={saveAdminDays} onBack={()=>setAdminSection(null)}/>
            )}
            {adminSection==="rounds"&&(
              <AdminRounds initDays={days} cupPlayers={cupPlayers} onSave={saveAdminRounds} onBack={()=>setAdminSection(null)}/>
            )}
            {adminSection==="matchups"&&(
              <AdminMatchups initDays={days} cupPlayers={cupPlayers} teams={teams}
                onSave={saveAdminMatchups} onBack={()=>setAdminSection(null)}/>
            )}
            {adminSection==="admins"&&(
              <AdminAdmins
                allPlayers={uniquePlayers}
                initAdminPlayers={meta.adminPlayers||[]}
                onSave={saveAdminAdmins}
                onBack={()=>setAdminSection(null)}/>
            )}
            {adminSection==="scores"&&(
              <AdminScores days={days} onBack={()=>setAdminSection(null)}
                onOpenMatch={(di,m)=>{
                  if(m.companionId){const companion=days[di].matches.find(x=>x.id===m.companionId);if(companion)setActiveGroup({dayIdx:di,matchIds:[m.id,m.companionId]});else setActiveMatch({dayIdx:di,matchId:m.id});}
                  else setActiveMatch({dayIdx:di,matchId:m.id});
                  setAdminSection(null);
                }}/>
            )}
          </div>
        )}

        {/* SCORES TAB */}
        {tab==="leaderboard"&&(()=>{
          const lbDay=days[boardDayIdx];
          if (!lbDay) return null;
          const playerRows=[];
          for (const m of lbDay.matches) {
            const course=getCourse(lbDay,m);
            const isSingles=!m.player1b;
            const sides=cupSidesOf(m);
            const mr=lbDay.rounds?.[m.roundIdx??0]||{};
            const matchOver=["complete","halved"].includes(computeMatchStatus(m.scores,"A","B",m.startHole||0,mr.totalHoles||18).state);
            const players=isSingles
              ?[{name:m.player1a,gross:m.grossP1a,team:"A"},{name:m.player2a,gross:m.grossP2a,team:"B"}]
              :[{name:m.player1a,gross:m.grossP1a,team:"A"},{name:m.player1b,gross:m.grossP1b,team:"A"},{name:m.player2a,gross:m.grossP2a,team:"B"},{name:m.player2b,gross:m.grossP2b,team:"B"}];
            for (const p of players) {
              if (!p.name) continue;
              const grossArr=Array.isArray(p.gross)?p.gross:Array(18).fill(null);
              let toPar=0,holesPlayed=0;
              for (let i=0;i<18;i++) { if(grossArr[i]!==null){toPar+=grossArr[i]-(course.par?.[i]||4);holesPlayed++;} }
              // A player has a row per match, so a two-round day lists them twice; key rows by match.
              playerRows.push({key:`${m.id}-${p.name}`,roundIdx:m.roundIdx??0,name:p.name,team:p.team==="A"?sides.teamAId:sides.teamBId,gross:grossArr,toPar,holesPlayed,final:matchOver,teeTime:m.teeTime,course});
            }
          }
          const multiRound=new Set(playerRows.map(r=>r.roundIdx)).size>1;
          // Best score to par first; players level to par share a position (utils/board.js).
          const started=rankPlayers(playerRows);
          const notStarted=playerRows.filter(r=>r.holesPlayed===0).sort((a,b)=>(a.teeTime||"").localeCompare(b.teeTime||""));
          const fmtPar=(n,p)=>p===0?"—":n===0?"E":n>0?`+${n}`:`${n}`;
          const parColor=(n,p)=>p===0?MUTED:n<0?"var(--live)":n===0?"var(--text)":n<=2?"var(--bogey-ink)":"var(--double-ink)";
          // The shared score shapes, scaled down (see ScoreShape).
          const HoleScore=({gross,par})=><div style={{display:"flex",justifyContent:"center"}}><ScoreShape gross={gross} par={par} size={22} fontSize={13} weight={500}/></div>;
          const course=lbDay.rounds?.[0]?.course||lbDay.course||{par:Array(18).fill(4)};
          return (
            <div style={{paddingBottom:30}}>
              {days.length>1&&<div role="tablist" style={{display:"flex",margin:"-12px -12px 12px",borderBottom:`1px solid ${BORDER}`}}>
                {days.map((d,i)=>(
                  <button key={i} role="tab" aria-selected={boardDayIdx===i} onClick={()=>setBoardDayOverride(i)}
                    style={{flex:1,height:44,minHeight:44,background:"none",border:"none",borderBottom:`2px solid ${boardDayIdx===i?TEXT:"transparent"}`,marginBottom:-1,color:boardDayIdx===i?TEXT:MUTED,fontWeight:boardDayIdx===i?600:400,fontSize:14,cursor:"pointer",padding:0}}>
                    {dayName(d.label)||`Day ${i+1}`}
                  </button>
                ))}
              </div>}
              <h2 className="serif" style={{fontSize:16,fontWeight:700,color:TEXT,margin:"0 0 8px",textAlign:"center"}}>Individual scores</h2>
              {started.length===0&&notStarted.length===0?(
                <div style={{textAlign:"center",padding:"40px 20px",color:"var(--muted)"}}><div style={{marginBottom:8,display:"flex",justifyContent:"center"}}><Icon name="card" size={24}/></div><div style={{fontSize:15}}>No scores entered yet</div></div>
              ):(
                <div>
                  {started.length>0&&(()=>{
                    // Front 9 / Back 9 / Total: a full 18-hole row doesn't fit a phone, and the
                    // back nine used to hide behind the OUT column. ±PAR lives on Total, so a
                    // nine's holes fit across a phone without scrolling.
                    const holes=scoreView==="front"?[0,1,2,3,4,5,6,7,8]:scoreView==="back"?[9,10,11,12,13,14,15,16,17]:[];
                    const showOut=scoreView!=="back", showIn=scoreView!=="front", showTot=scoreView==="total";
                    const sumPar=(a,b)=>course.par.slice(a,b).reduce((x,y)=>x+y,0);
                    const half=(row,a,b)=>{const g=row.gross.slice(a,b),n=g.filter(x=>x!==null).length;if(!n)return{n,v:null,d:0};const v=g.reduce((x,y)=>x+(y||0),0);return{n,v,d:v-row.course.par.slice(a,b).reduce((x,y,i)=>g[i]!==null?x+y:x,0)};};
                    const th={textAlign:"center",padding:"5px 1px",fontSize:12,color:"var(--muted)",borderBottom:`1px solid ${BORDER}`};
                    const sumTh={...th,padding:"5px 3px",color:"var(--muted2)",borderLeft:`1px solid ${BORDER}`};
                    // The POS + PLAYER cells stay put while the holes scroll under them.
                    const pin=(bg,left)=>({position:"sticky",left,zIndex:1,background:bg});
                    return (
                      <>
                        <div style={{display:"flex",border:`1px solid ${BORDER}`,borderRadius:2,padding:3,marginBottom:8,gap:3,maxWidth:320,marginLeft:"auto",marginRight:"auto"}}>
                          {[["front","Front 9"],["back","Back 9"],["total","Total"]].map(([v,l])=>(
                            <button key={v} onClick={()=>setScoreView(v)} style={{flex:1,padding:"7px 0",border:"none",borderRadius:2,background:scoreView===v?`color-mix(in srgb, var(--accent) 20%, transparent)`:"transparent",color:scoreView===v?"var(--accent)":"var(--muted2)",fontWeight:700,fontSize:12,cursor:"pointer"}}>{l}</button>
                          ))}
                        </div>
                        <div style={{overflowX:"auto",WebkitOverflowScrolling:"touch",borderRadius:2,background:CARD}}>
                        <table style={{borderCollapse:"collapse",width:"100%",background:CARD,fontVariantNumeric:"tabular-nums"}}>
                          <thead>
                            <tr style={{background:"var(--panel-b)"}}>
                              <td style={{...th,...pin("var(--panel-b)",0),width:24,textAlign:"left",padding:"5px 6px"}}>Pos</td>
                              <td style={{...th,...pin("var(--panel-b)",24),textAlign:"left",padding:"5px 6px"}}>Player</td>
                              <td style={{...th,padding:"5px 4px",color:"var(--text-b)",fontWeight:700}}>To par</td>
                              {holes.map(i=><td key={i} style={{...th,width:22}}>{i+1}</td>)}
                              {showOut&&<td style={sumTh}>Out</td>}
                              {showIn&&<td style={sumTh}>In</td>}
                              {showTot&&<td style={{...sumTh,color:"var(--text-b)",fontWeight:700}}>Total</td>}
                            </tr>
                            <tr style={{background:"var(--panel-a)"}}>
                              <td style={{...th,...pin("var(--panel-a)",0),fontSize:12}}></td>
                              <td style={{...th,...pin("var(--panel-a)",24),fontSize:12,textAlign:"left",padding:"3px 6px"}}>Par</td>
                              <td style={{...th,padding:"3px"}}></td>
                              {holes.map(i=><td key={i} style={{...th,color:"var(--muted2)",padding:"3px 1px"}}>{course.par[i]}</td>)}
                              {showOut&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(0,9)}</td>}
                              {showIn&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(9,18)}</td>}
                              {showTot&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(0,18)}</td>}
                            </tr>
                          </thead>
                          <tbody>
                            {started.map((row,ri)=>{
                              const bg=CARD;
                              const out=half(row,0,9), inn=half(row,9,18);
                              const sumCell=(h)=><td style={{textAlign:"center",padding:"4px 3px",borderLeft:`1px solid ${BORDER}`,fontSize:12,fontWeight:700,color:h.n>0?parColor(h.d,h.n):MUTED}}>{h.n>0?h.v:"—"}</td>;
                              return (
                                <tr key={row.key} style={{background:bg,borderTop:`1px solid ${BORDER}`}}>
                                  <td style={{...pin(bg,0),padding:"8px 6px",fontSize:12,fontWeight:700,color:"var(--muted2)",whiteSpace:"nowrap"}}>{row.pos}</td>
                                  <td style={{...pin(bg,24),padding:"8px 4px 8px 6px",maxWidth:holes.length?104:160}}>
                                    <div style={{display:"flex",alignItems:"center",gap:6,minWidth:0}}>
                                      <span style={{width:4,alignSelf:"stretch",minHeight:28,borderRadius:2,background:teamFillOf(row.team),boxShadow:teamOutline(teamFillOf(row.team),theme),flexShrink:0}}/>
                                      <div style={{minWidth:0}}>
                                        <div style={{fontSize:14,fontWeight:500,color:TEXT,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{row.name}</div>
                                        <div style={{fontSize:12,color:MUTED}}>{row.final||row.holesPlayed>=18?"F":`Thru ${row.holesPlayed}`}{multiRound?` · R${row.roundIdx+1}`:""}</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{textAlign:"center",padding:"4px 4px",fontSize:15,fontWeight:700,color:parColor(row.toPar,row.holesPlayed),whiteSpace:"nowrap"}}>{fmtPar(row.toPar,row.holesPlayed)}</td>
                                  {holes.map(i=><td key={i} style={{textAlign:"center",padding:"4px 1px"}}><HoleScore gross={row.gross[i]} par={row.course.par?.[i]||4}/></td>)}
                                  {showOut&&sumCell(out)}
                                  {showIn&&sumCell(inn)}
                                  {showTot&&<td style={{textAlign:"center",padding:"4px 3px",borderLeft:`1px solid ${BORDER}`,fontSize:12,fontWeight:700,color:parColor(row.toPar,row.holesPlayed)}}>{row.holesPlayed>0?row.gross.filter(g=>g!==null).reduce((a,b)=>a+b,0):"—"}</td>}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        </div>
                      </>
                    );
                  })()}
                  {notStarted.length>0&&<div style={{marginTop:12}}>
                    <div style={{fontSize:12,color:MUTED,marginBottom:6}}>Not started</div>
                    {notStarted.map(r=>(
                      <div key={r.key} style={{display:"flex",justifyContent:"space-between",padding:"8px 10px",background:CARD,borderRadius:2,marginBottom:4}}>
                        <span style={{fontSize:14,fontWeight:600,color:TEXT,display:"inline-flex",alignItems:"center",gap:6}}><span style={{width:4,height:16,borderRadius:2,background:teamFillOf(r.team),boxShadow:teamOutline(teamFillOf(r.team),theme)}}/>{r.name}{multiRound&&<span style={{fontSize:12,color:MUTED,marginLeft:5}}>R{r.roundIdx+1}</span>}</span>
                        <span style={{fontSize:12,color:MUTED}}>{r.teeTime||"—"}</span>
                      </div>
                    ))}
                  </div>}
                </div>
              )}
            </div>
          );
        })()}

        <ReportProblem cupId={cupId} cupName={meta.name} player={currentPlayer} tab={tab}/>
      </div>
    </div>
  );
}
