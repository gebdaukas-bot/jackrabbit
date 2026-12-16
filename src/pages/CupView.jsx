import { Fragment, useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { db, ref, onValue, set, update } from "../firebase";
import { computeMatchStatus, standings, courseHcp, playingHcp, strokesOffLow, matchStrokes, SHAMBLE_ALLOWANCE, GOLD } from "../utils/scoring";
import { getTeams, cupSidesFor, matchTeams, teamsToMeta, autoShort, MAX_TEAMS, TEAM_IDS, DEFAULT_TEAM_COLORS, DEFAULT_TEAM_NAMES } from "../utils/teams";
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
import DesignStandings, { StyleSwitcher } from "../design/DesignStandings";
import { styleSeen } from "../design/tokens";
import MatchRow, { shortName, clockTime, fmtStrokes, fmtPts, Swatch, HoleStrip } from "../components/MatchRow";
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
    <button onClick={() => setOpen(true)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 14, padding: "12px 16px", marginBottom: 12, cursor: "pointer", color: TEXT, fontSize: 12, fontWeight: 700 }}>
      <span style={{ color: "var(--live)", fontSize: 16 }}>✓</span> Setup complete <span style={{ marginLeft: "auto", color: MUTED, fontWeight: 400 }}>Review</span>
    </button>
  );
  return (
    <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16, marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: MUTED, fontFamily: "var(--mono)", letterSpacing: 1, flex: 1 }}>SETUP CHECKLIST</div>
        <div style={{ fontSize: 12, color: allDone ? "#4caf50" : "var(--gold-text)", fontWeight: 800, fontFamily: "var(--mono)" }}>{doneCount}/{items.length}</div>
        {allDone && <button onClick={() => setOpen(false)} style={{ marginLeft: 10, background: "none", border: "none", color: MUTED, fontSize: 12, cursor: "pointer" }}>Hide</button>}
      </div>
      <div style={{ height: 4, background: CARD2, borderRadius: 2, marginBottom: 10, overflow: "hidden" }}>
        <div style={{ width: `${(doneCount / items.length) * 100}%`, height: "100%", background: allDone ? "#4caf50" : GOLD }} />
      </div>
      {items.map((it, i) => (
        <div key={i} onClick={it.key ? () => onOpen(it.key) : undefined}
          style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: i ? `1px solid ${BORDER}` : "none", cursor: it.key ? "pointer" : "default" }}>
          <div style={{ width: 20, height: 20, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 900,
            background: it.done ? "#4caf5022" : "none", border: `1.5px solid ${it.done ? "#4caf50" : MUTED}`, color: "var(--live)" }}>{it.done ? "✓" : ""}</div>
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





// A sideways-scrolling row that fades at whichever edge has more to see, so a
// cut-off chip is visibly "more this way" rather than just clipped.
function FadeRow({ children, style }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    upd(); el.addEventListener("scroll", upd, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(upd) : null; ro?.observe(el);
    return () => { el.removeEventListener("scroll", upd); ro?.disconnect(); };
  }, []);
  const mask = `linear-gradient(to right, ${edge.l ? "transparent, #000 28px" : "#000"}, ${edge.r ? "#000 calc(100% - 28px), transparent" : "#000"})`;
  return <div ref={ref} className="fade-row" style={{ display: "flex", gap: 2, overflowX: "auto", scrollbarWidth: "none", WebkitMaskImage: mask, maskImage: mask, ...style }}>{children}</div>;
}

// One day's board: a single small line for format, points and course, then
// every match in one list (left team vs right team) with thin dividers.
function DayBlock({ day, dayIdx, contests = {}, teams, onOpen, canEdit, warmupScores, teamColorOf, canScoreWarmup, onOpenWarmup, expandedId = null, renderDetail, hideInfo = false }) {
  const { BORDER, TEXT, MUTED, CARD } = useTheme();
  const twoTeam = teams.length === 2;
  const rounds = day.rounds || [{ format: day.format, course: day.course }];
  const multiRound = rounds.length > 1;
  const formats = [...new Set(rounds.filter(r=>!isWarmup(r)).map(r=>r.format).filter(Boolean))];
  const points = [...new Set(rounds.filter(r=>!isWarmup(r)).map(r=>r.pointValue??1))];
  const pts = v => `${fmt(v)} pt${v===1?"":"s"}`;
  // "Best Ball · 2 pts · Cedar Ridge (Blue)": short enough not to truncate; tap for the rest.
  const shortFormat = f => (f||"").replace(/^\dv\d\s+/i,"");
  const shortCourse = c => c?.name ? `${c.name.replace(/\s*[-–]\s*.*$/,"").replace(/\s+(golf club|golf links|country club|golf course|golf resort|resort)$/i,"")}${(c.teeName||c.selectedTee?.name)?` (${(c.teeName||c.selectedTee?.name).replace(/\s*\((m|w|men|women)\)\s*$/i,"").replace(/\s*tees?$/i,"")})`:""}` : null;
  const info = [formats.length===1?shortFormat(formats[0]):null, points.length===1?pts(points[0]):null, !multiRound?shortCourse(rounds[0].course):null].filter(Boolean).join(" · ");
  const [infoOpen, setInfoOpen] = useState(false);
  const c0 = rounds[0]?.course;
  return (
    <section style={{ marginBottom:14 }}>
      {!hideInfo&&info&&(
        <button onClick={()=>setInfoOpen(o=>!o)} aria-expanded={infoOpen} style={{ display:"block", width:"100%", textAlign:"left", background:"none", border:"none", padding:"2px 2px 6px", minHeight:28, fontSize:12, color:MUTED, cursor:"pointer" }}>
          {info} <span aria-hidden style={{ fontSize:10 }}>{infoOpen?"▲":"▼"}</span>
          {infoOpen&&<span style={{ display:"block", marginTop:4, lineHeight:1.5, color:TEXT }}>
            {rounds.filter(r=>!isWarmup(r)).map((r,i)=>(
              <span key={i} style={{ display:"block" }}>{multiRound?`Round ${i+1}: `:""}{r.format||"Match play"} · {fmt(r.pointValue??1)} point{(r.pointValue??1)===1?"":"s"} per match{r.course?.name?` · ${courseLabel(r.course)}`:""}{r.course?.rating?` · ${r.course.rating}/${r.course.slope}`:""}{r.totalHoles&&r.totalHoles!==18?` · ${r.totalHoles} holes`:""}</span>
            ))}
          </span>}
        </button>
      )}
      {rounds.map((round, ri)=>{
        if (isWarmup(round)) return (
          <div key={ri} style={{ marginBottom:8, borderRadius:12, overflow:"hidden", border:`1px solid ${BORDER}` }}>
            <WarmupRound round={round} scores={warmupScores?.[round.id]} teamColorOf={teamColorOf}
              canScore={canScoreWarmup} onOpen={gi=>onOpenWarmup(ri,gi)}/>
          </div>
        );
        // Live first, then upcoming by tee time, then final. The two singles of a
        // group stay together (ordered by the livelier of the two).
        const inRound = day.matches.filter(m=>(m.roundIdx??0)===ri);
        const rank = m => { const r=day.rounds?.[m.roundIdx??0]||{}; const st=computeMatchStatus(m.scores,"A","B",m.startHole||0,r.totalHoles||18); return ["live","gap","extra"].includes(st.state)?0:st.state==="pending"?1:2; };
        const groups = [];
        const seen = new Set();
        for (const m of [...inRound].sort((a,b)=>a.id-b.id)) {
          if (seen.has(m.id)) continue;
          const mate = m.companionId ? inRound.find(x=>x.id===m.companionId) : null;
          const g = mate ? [m, mate].sort((a,b)=>a.id-b.id) : [m];
          g.forEach(x=>seen.add(x.id));
          groups.push(g);
        }
        groups.sort((g1,g2)=>Math.min(...g1.map(rank))-Math.min(...g2.map(rank)) || teeMinutes(g1[0].teeTime)-teeMinutes(g2[0].teeTime) || g1[0].id-g2[0].id);
        const roundMatches = groups.flat();
        const groupPos = new Map(groups.flatMap(g=>g.map((m,i)=>[m.id,{i,n:g.length}])));
        if (!roundMatches.length && multiRound) return null;
        return (
          <div key={ri} style={{ marginBottom:8 }}>
            {multiRound && (
              <div style={{ fontSize:12, fontWeight:700, color:MUTED, padding:"2px 2px 6px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                {[formats.length>1?shortFormat(round.format):`Round ${ri+1}`, points.length>1?pts(round.pointValue??1):null, shortCourse(round.course)].filter(Boolean).join(" · ")}
              </div>
            )}
            {roundMatches.length>0&&(
              <div style={{ borderRadius:12, overflow:"hidden", border:`1px solid ${BORDER}`, background:CARD }}>
                {/* Two teams: name them once over the list. */}
                {twoTeam&&(
                  <div style={{ display:"flex", justifyContent:"space-between", padding:"6px 12px", fontSize:12, fontWeight:700, color:MUTED, borderBottom:"1px solid var(--sep)" }}>
                    <span style={{ display:"inline-flex", alignItems:"center", gap:6, minWidth:0 }}><Swatch color={teams[0].color}/>{teams[0].name}</span>
                    <span style={{ display:"inline-flex", alignItems:"center", gap:6, minWidth:0 }}>{teams[1].name}<Swatch color={teams[1].color}/></span>
                  </div>
                )}
                {roundMatches.map((m,i)=>(
                  <Fragment key={m.id}>
                    <MatchRow match={m} teams={teams} onOpen={onOpen} canEdit={canEdit(m.id)} round={round} divider={i<roundMatches.length-1||expandedId===m.id}
                      hideTee={groupPos.get(m.id)?.i>0&&roundMatches[i-1]?.teeTime===m.teeTime} dividerStyle={groupPos.get(m.id)?.i<groupPos.get(m.id)?.n-1&&expandedId!==m.id?"dashed":"solid"}/>
                    {/* A tapped match opens its hole-by-hole card right below it. */}
                    {expandedId===m.id&&renderDetail&&<div style={{ borderBottom:i<roundMatches.length-1?"1px solid var(--sep)":"none" }}>{renderDetail(m)}</div>}
                  </Fragment>
                ))}
              </div>
            )}
            {/* What the bracketed numbers are, once per board. */}
            {ri===rounds.length-1&&day.matches.length>0&&(
              <div style={{ padding:"6px 4px 0", fontSize:12, color:MUTED, textAlign:"right" }}>(4) = strokes received</div>
            )}
            {/* Side contests for this round and who leads them. */}
            {["ld","ctp"].some(t=>round.contests?.[t]!=null)&&(
              <div style={{ display:"flex", gap:6, padding:"4px 0 8px" }}>
                {["ld","ctp"].filter(t=>round.contests?.[t]!=null).map(t=>{
                  const c = contests[contestKey(dayIdx, ri, t)];
                  const team = c && teams.find(x=>x.id===c.team);
                  return (
                    <div key={t} style={{ flex:1, minWidth:0, padding:"8px 10px", borderRadius:12, background:"var(--panel-e)", border:`1px solid ${BORDER}` }}>
                      <div style={{ fontSize:12, fontWeight:800, color:"var(--gold-text)", fontFamily:"var(--mono)", letterSpacing:0.5 }}>{t==="ld"?"🏌️ LONGEST DRIVE":"🎯 CLOSEST TO PIN"} · #{round.contests[t]+1}</div>
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginTop:4, fontSize:12, fontWeight:800, color:c?"var(--text-b)":"var(--muted)", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                        {team&&<TeamChip color={team.color}/>}{c ? c.name : "Up for grabs"}
                        {c&&t==="ctp"&&<span style={{ marginLeft:"auto", fontFamily:"var(--mono)", color:"var(--gold-text)" }}>{fmtFeet(c.inches)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

// ── Admin sub-editors ─────────────────────────────────────────────────────────

function AdminHeader({ title, onBack, onSave, saving }) {
  const { BORDER, MUTED, TEXT } = useTheme();
  return (
    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,paddingBottom:12,borderBottom:`1px solid ${BORDER}`}}>
      <button onClick={onBack} style={{background:"none",border:`1px solid ${BORDER}`,borderRadius:8,padding:"5px 10px",color:MUTED,fontSize:12,cursor:"pointer",flexShrink:0}}>← Back</button>
      <div style={{fontSize:14,fontWeight:800,color:TEXT,flex:1}}>{title}</div>
      {onSave&&<button onClick={onSave} disabled={saving} style={{padding:"8px 16px",background:GOLD,border:"none",borderRadius:8,color:"#000",fontWeight:800,fontSize:12,cursor:saving?"wait":"pointer",flexShrink:0}}>{saving?"Saving…":"Save"}</button>}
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
      <AdminHeader title="Players & Handicaps" onBack={onBack} onSave={handleSave} saving={saving}/>
      {players.map((p,i)=>(
        <div key={i} style={{display:"flex",alignItems:"center",gap:6,padding:"8px 0",borderBottom:`1px solid ${BORDER}`}}>
          <input value={p.name} onChange={e=>setPlayers(ps=>ps.map((x,j)=>j===i?{...x,name:e.target.value}:x))}
            style={{flex:1,padding:"6px 8px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:6,color:TEXT,fontSize:12,outline:"none",minWidth:0}}/>
          <button onClick={()=>setPlayers(ps=>ps.map((x,j)=>j===i?{...x,team:nextTeam(x.team)}:x))}
            title="Tap to move to the next team"
            style={{padding:"5px 9px",background:"none",border:`1px solid ${teamOf(p.team).colorDisp}`,borderRadius:6,color:teamOf(p.team).colorDisp,fontSize:12,fontWeight:800,cursor:"pointer",flexShrink:0,fontFamily:"var(--mono)",maxWidth:78,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
            {teamOf(p.team).short}
          </button>
          <div style={{display:"flex",flexShrink:0}}>
            <button onClick={()=>adj(i,-0.1)} style={{width:24,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"4px 0 0 4px",color:MUTED,cursor:"pointer",fontSize:14,lineHeight:1}}>−</button>
            <div style={{width:48,height:28,background:CARD2,border:`1px solid ${BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:"var(--gold-text)",fontFamily:"var(--mono)"}}>{fmtH(p.hcp)}</div>
            <button onClick={()=>adj(i,0.1)} style={{width:24,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"0 4px 4px 0",color:MUTED,cursor:"pointer",fontSize:14,lineHeight:1}}>+</button>
          </div>
          <button onClick={()=>setPlayers(ps=>ps.filter((_,j)=>j!==i))} style={{background:"none",border:"none",color:"#e74c3c",cursor:"pointer",fontSize:16,padding:"0 2px",flexShrink:0}}>×</button>
        </div>
      ))}
      <button onClick={()=>setPlayers(ps=>[...ps,{name:"",team:teams[0].id,hcp:0}])}
        style={{width:"100%",marginTop:12,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:8,color:MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>
        + ADD PLAYER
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

  // Picking a tee sets the round's slope/rating (what RECALC HCPs works from)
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
      {days.length>1&&<div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap"}}>{days.map((d,di)=><button key={di} onClick={()=>{setSelDay(di);setSelRound(0);}} style={{padding:"4px 10px",background:selDay===di?GOLD:"none",border:`1px solid ${selDay===di?GOLD:BORDER}`,borderRadius:6,color:selDay===di?"#000":MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>{d.label}</button>)}</div>}
      {days[selDay]?.rounds.length>1&&<div style={{display:"flex",gap:6,marginBottom:10}}>{days[selDay].rounds.map((_,ri)=><button key={ri} onClick={()=>setSelRound(ri)} style={{padding:"4px 10px",background:selRound===ri?GOLD:"none",border:`1px solid ${selRound===ri?GOLD:BORDER}`,borderRadius:6,color:selRound===ri?"#000":MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>Round {ri+1}</button>)}</div>}
      <div style={{marginBottom:12}}>
        <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>COURSE NAME</div>
        <CourseSearch key={`${selDay}-${selRound}`} query={course.name||""} onQueryChange={name=>updateCourse({name})}
          onTee={applyTee} selectedTee={course.teeName}/>
        <select value="" onChange={e=>{const c=BUILT_IN_COURSES.find(x=>x.name===e.target.value); if(!c) return; if(c.tees?.length) applyTee(c,c.tees[0]); else updateCourse({...courseFromTee(c),slope:null,rating:null,teeName:null});}}
          style={{width:"100%",marginTop:8,padding:"9px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:MUTED,fontSize:14,outline:"none",cursor:"pointer"}}>
          <option value="">…or load a saved course</option>
          {[...BUILT_IN_COURSES].sort((a,b)=>a.name.localeCompare(b.name)).map(c=><option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        {course.teeName&&<div style={{fontSize:12,color:"var(--gold-text)",marginTop:8,fontFamily:"var(--mono)"}}>Playing the {course.teeName} tees · Rating {course.rating} · Slope {course.slope} — strokes for matches not yet started update automatically when you save.</div>}
      </div>
      {/* Side contests for this round: the hole for each, or none. Longest drive is
          offered on par 4s and 5s only, closest to the pin on par 3s only. */}
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        {[["ld","LONGEST DRIVE HOLE"],["ctp","CLOSEST TO THE PIN HOLE"]].map(([t,label])=>(
          <div key={t} style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>{label}</div>
            <select value={round.contests?.[t]??""} onChange={e=>updateRoundField("contests",{...(round.contests||{}),[t]:e.target.value===""?null:Number(e.target.value)})}
              style={{width:"100%",padding:"9px 8px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",cursor:"pointer"}}>
              <option value="">None</option>
              {(course.par||[]).map((p,i)=>(t==="ctp"?p===3:p!==3)&&<option key={i} value={i}>Hole {i+1} · par {p}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        <div style={{flex:1}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>HOLES</div>
          <div style={{display:"flex",gap:6}}>
            {[18,9].map(n=>(
              <button key={n} onClick={()=>updateRoundField("totalHoles",n===18?undefined:n)}
                style={{flex:1,padding:"8px 0",background:(round.totalHoles||18)===n?GOLD:CARD2,border:`1px solid ${(round.totalHoles||18)===n?GOLD:BORDER}`,borderRadius:8,color:(round.totalHoles||18)===n?"#000":TEXT,fontSize:14,fontWeight:700,cursor:"pointer",fontFamily:"var(--mono)"}}>{n}</button>
            ))}
          </div>
        </div>
        <div style={{flex:1}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>POINT VALUE</div>
          <input type="number" step={0.5} min={0.5} max={5}
            value={round.pointValue??1}
            onChange={e=>{const v=parseFloat(e.target.value); if(!isNaN(v)) updateRoundField("pointValue",v===1?undefined:v);}}
            style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontWeight:700,fontFamily:"var(--mono)"}}/>
        </div>
      </div>
      {(round.totalHoles||18)===9&&<div style={{fontSize:12,color:MUTED,marginBottom:12,fontFamily:"var(--mono)"}}>Set which 9 holes each match plays via its "start hole" field in the Matchups editor (hole 1 = front 9, hole 10 = back 9).</div>}
      <div style={{display:"flex",gap:10,marginBottom:12}}>
        {[["slope","SLOPE RATING",55,155,1],["rating","COURSE RATING",60,85,0.1]].map(([field,label,mn,mx,step])=>(
          <div key={field} style={{flex:1}}>
            <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>{label}</div>
            <input type="number" step={step} min={mn} max={mx}
              value={course[field]??(field==="slope"?113:(course.par?.reduce((a,b)=>a+b,0)||72))}
              onChange={e=>{
                const v=parseFloat(e.target.value); if(isNaN(v)) return;
                setDays(ds=>ds.map((d,di)=>di!==selDay?d:{...d,rounds:d.rounds.map((r,ri)=>ri!==selRound?r:{...r,course:{...r.course,[field]:v}})}));
              }}
              style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontWeight:700,fontFamily:"var(--mono)"}}/>
          </div>
        ))}
        <div style={{textAlign:"center",paddingTop:18}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>PAR</div>
          <div style={{fontSize:16,fontWeight:900,color:TEXT,fontFamily:"var(--mono)"}}>{course.par?.reduce((a,b)=>a+b,0)||"—"}</div>
        </div>
      </div>
      {["par","hcp","yardage"].map(field=>(
        <div key={field} style={{marginBottom:12}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:6}}>{field==="par"?"PAR PER HOLE":field==="hcp"?"HANDICAP INDEX":"YARDAGE"}</div>
          <div style={{overflowX:"auto"}}>
            <div style={{display:"flex",gap:3,minWidth:"max-content"}}>
              {Array.from({length:18},(_,i)=>(
                <div key={i} style={{textAlign:"center"}}>
                  <div style={{fontSize:12,color:MUTED,marginBottom:2,fontFamily:"var(--mono)"}}>{i+1}</div>
                  <input type="number" min={field==="par"?3:field==="hcp"?1:1} max={field==="par"?5:field==="hcp"?18:700}
                    value={field==="yardage"?(course.yardage?.[i]??""):(course[field]?.[i]||(field==="par"?4:i+1))}
                    placeholder={field==="yardage"?"—":undefined}
                    onChange={e=>updateHole(field,i,e.target.value)}
                    style={{width:field==="yardage"?38:30,height:30,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:4,color:TEXT,fontSize:12,textAlign:"center",outline:"none",padding:0}}/>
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

  const chip = on => ({padding:"5px 9px",background:on?GOLD:"none",border:`1px solid ${on?GOLD:BORDER}`,borderRadius:6,color:on?"#000":MUTED,fontSize:12,cursor:"pointer",fontWeight:on?800:400});
  const dashed = {flex:1,padding:"8px",background:"none",border:`1px dashed ${BORDER}`,borderRadius:8,color:MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"};

  return (
    <div>
      <AdminHeader title="Edit Rounds" onBack={onBack} onSave={handleSave} saving={saving}/>
      {days.map((day,di)=>(
        <div key={di} style={{marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:8}}>{day.label?.toUpperCase()}</div>
          {day.rounds.map((r,ri)=>(
            <div key={ri} style={{background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,padding:12,marginBottom:8}}>
              {day.rounds.length>1&&
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>ROUND {ri+1}</div>
                  <button onClick={()=>removeRound(di,ri)} title="Remove this round (deletes its matches and scores)"
                    style={{background:"none",border:"none",color:"#e74c3c",cursor:"pointer",fontSize:14,lineHeight:1}}>×</button>
                </div>}
              {isWarmup(r) ? (
                <div>
                  <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",marginBottom:8}}>WARMUP · no points · tee-time groups</div>
                  {(r.groups||[]).map((g,gi)=>{
                    // A player can only be in one group per warmup.
                    const taken = new Set((r.groups||[]).flatMap((x,k)=>k===gi?[]:x.players||[]));
                    return (
                      <div key={gi} style={{borderTop:`1px solid ${BORDER}`,padding:"8px 0"}}>
                        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:6}}>
                          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>GROUP {gi+1}</div>
                          <input value={g.teeTime||""} placeholder="Tee time" onChange={e=>setGroup(di,ri,gi,x=>({...x,teeTime:e.target.value}))}
                            style={{flex:1,padding:"5px 8px",background:"none",border:`1px solid ${BORDER}`,borderRadius:6,color:TEXT,fontSize:12,outline:"none",minWidth:0}}/>
                          <button onClick={()=>setRound(di,ri,x=>({...x,groups:(x.groups||[]).filter((_,k)=>k!==gi)}))} title="Remove group"
                            style={{background:"none",border:"none",color:"#e74c3c",cursor:"pointer",fontSize:14,lineHeight:1}}>×</button>
                        </div>
                        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                          {cupPlayers.filter(p=>!taken.has(p.name)).map(p=>(
                            <button key={p.name} onClick={()=>togglePlayer(di,ri,gi,p.name)} style={chip(g.players.includes(p.name))}>{p.name}</button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <button onClick={()=>setRound(di,ri,x=>({...x,groups:[...(x.groups||[]),{teeTime:"",players:[]}]}))} style={{...dashed,width:"100%",marginTop:6}}>+ ADD GROUP</button>
                </div>
              ) :
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {["2v2 Best Ball","Singles","Scramble","Shamble"].map(f=>(
                  <button key={f} onClick={()=>setDays(ds=>ds.map((d,i)=>i!==di?d:{...d,rounds:d.rounds.map((x,j)=>j!==ri?x:{...x,format:f})}))}
                    style={{padding:"6px 12px",background:r.format===f?GOLD:"none",border:`1px solid ${r.format===f?GOLD:BORDER}`,borderRadius:6,color:r.format===f?"#000":MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)",fontWeight:r.format===f?800:400}}>
                    {f}
                  </button>
                ))}
              </div>}
            </div>
          ))}
          {day.rounds.length<MAX_ROUNDS_PER_DAY&&(
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>addRound(di,false)} style={dashed}>+ ADD ROUND</button>
              <button onClick={()=>addRound(di,true)} style={dashed}>+ ADD WARMUP</button>
            </div>
          )}
        </div>
      ))}
      <button onClick={addDay} style={{...dashed,width:"100%",padding:"10px"}}>+ ADD DAY</button>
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
        style={{flex:1,padding:"5px 6px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:6,color:TEXT,fontSize:12,cursor:"pointer",minWidth:0}}>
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
        <button onClick={()=>adj(-0.1)} style={{width:22,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"6px 0 0 6px",color:MUTED,cursor:"pointer",fontSize:12,lineHeight:1}}>−</button>
        <input
          type="number" inputMode="decimal" step="0.1" min="0"
          value={display}
          onChange={e=>setVal(e.target.value)}
          onBlur={e=>{
            const n=parseFloat(e.target.value);
            if(isNaN(n)) setVal(0); else setVal(Math.round(n*10)/10);
          }}
          style={{width:44,height:28,background:CARD2,border:`1px solid ${BORDER}`,borderLeft:"none",borderRight:"none",textAlign:"center",fontSize:12,fontWeight:800,color,fontFamily:"var(--mono)",outline:"none",MozAppearance:"textfield"}}
        />
        <button onClick={()=>adj(0.1)} style={{width:22,height:28,background:"none",border:`1px solid ${BORDER}`,borderRadius:"0 6px 6px 0",color:MUTED,cursor:"pointer",fontSize:12,lineHeight:1}}>+</button>
      </div>
    );
  };

  return (
    <div>
      <AdminHeader title="Edit Matchups" onBack={onBack} onSave={handleSave} saving={saving}/>
      {days.map((day,di)=>(
        <div key={di} style={{marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:8}}>{day.label?.toUpperCase()}</div>
          {day.rounds.map((r,ri)=>{
            if (isWarmup(r)) return (
              <div key={ri} style={{marginBottom:10,fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>ROUND {ri+1} · WARMUP — tee-time groups and scores only, no matches or points</div>
            );
            const rMs=day.matches.filter(m=>(m.roundIdx??0)===ri);
            const isSingles=r.format==="Singles";
            return (
              <div key={ri} style={{marginBottom:10}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                  {day.rounds.length>1
                    ? <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>ROUND {ri+1} · {r.format}</div>
                    : <div/>}
                  <button onClick={()=>recalcHcps(di,ri)}
                    style={{padding:"4px 10px",background:"none",border:`1px solid ${GOLD}`,borderRadius:6,color:"var(--gold-text)",fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"var(--mono)",letterSpacing:0.5}}>
                    ⟳ RECALC HCPs
                  </button>
                </div>
                {rMs.map((m,mi)=>{
                  const isScramble=(m.format||r.format)==="Scramble";
                  return (
                  <div key={m.id} style={{background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,padding:10,marginBottom:8}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                      <div style={{display:"flex",alignItems:"center",gap:4}}>
                        <input value={m.teeTime||""} onChange={e=>setField(di,m.id,"teeTime",e.target.value)} placeholder="Tee time"
                          style={{width:70,padding:"3px 6px",background:"none",border:`1px solid ${BORDER}`,borderRadius:4,color:TEXT,fontSize:12,outline:"none",fontFamily:"var(--mono)"}}/>
                        {/* The hole this match tees off on, for shotgun or split starts — not a
                            group number. Anything other than hole 1 is called out in gold. */}
                        <label title="The hole this match starts on. Leave on hole 1 unless it's a shotgun or split start."
                          style={{display:"flex",alignItems:"center",gap:4,padding:"2px 4px 2px 6px",border:`1px solid ${(m.startHole||0)?GOLD:BORDER}`,borderRadius:4,background:(m.startHole||0)?`${GOLD}1f`:"none"}}>
                          <span style={{fontSize:12,color:(m.startHole||0)?"var(--gold-text)":MUTED,fontFamily:"var(--mono)",whiteSpace:"nowrap"}}>STARTS ON</span>
                          <select value={m.startHole||0} onChange={e=>setField(di,m.id,"startHole",parseInt(e.target.value,10)||0)}
                            style={{background:"none",border:"none",color:(m.startHole||0)?"var(--gold-text)":TEXT,fontSize:12,fontWeight:(m.startHole||0)?800:400,outline:"none",fontFamily:"var(--mono)",padding:0,cursor:"pointer"}}>
                            {Array.from({length:18},(_,h)=><option key={h} value={h}>{h===0?"Hole 1":`Hole ${h+1} (shotgun)`}</option>)}
                          </select>
                        </label>
                        <div style={{display:"flex",flexDirection:"column",gap:1}}>
                          <button onClick={()=>moveMatch(di,m.id,-1,ri)} disabled={mi===0}
                            style={{width:20,height:18,background:"none",border:`1px solid ${BORDER}`,borderRadius:3,color:mi===0?"var(--faint)":MUTED,cursor:mi===0?"default":"pointer",fontSize:12,lineHeight:1,padding:0}}>▲</button>
                          <button onClick={()=>moveMatch(di,m.id,1,ri)} disabled={mi===rMs.length-1}
                            style={{width:20,height:18,background:"none",border:`1px solid ${BORDER}`,borderRadius:3,color:mi===rMs.length-1?"var(--faint)":MUTED,cursor:mi===rMs.length-1?"default":"pointer",fontSize:12,lineHeight:1,padding:0}}>▼</button>
                        </div>
                      </div>
                      <button onClick={()=>removeMatch(di,m.id)} style={{background:"none",border:"none",color:"#e74c3c",cursor:"pointer",fontSize:14}}>×</button>
                    </div>
                    {pickTeams&&(
                      <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6}}>
                        {["A","B"].map(side=>{
                          const t=side==="A"?sidesOf(m).a:sidesOf(m).b;
                          return (
                            <div key={side} style={{flex:1,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                              {side==="B"&&<span style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",flexShrink:0}}>vs</span>}
                              <select value={t.id} onChange={e=>setSideTeam(di,m.id,side,e.target.value)}
                                style={{flex:1,padding:"4px 6px",background:CARD2,border:`1px solid ${t.colorDisp}`,borderRadius:6,color:t.colorDisp,fontSize:12,fontWeight:800,cursor:"pointer",minWidth:0,fontFamily:"var(--mono)"}}>
                                {teams.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:5}}>
                      <span style={{fontSize:12,color:sidesOf(m).a.colorDisp,fontWeight:800,fontFamily:"var(--mono)",width:pickTeams?24:10,flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pickTeams?sidesOf(m).a.short:"A"}</span>
                      <PSel di={di} matchId={m.id} field="player1a" side="A" isScramble={isScramble} format={m.format||r.format}/>
                      {!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1a" color={sidesOf(m).a.colorDisp}/>}
                      {!isSingles&&<PSel di={di} matchId={m.id} field="player1b" side="A" isScramble={isScramble} format={m.format||r.format}/>}
                      {!isSingles&&!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1b" color={sidesOf(m).a.colorDisp}/>}
                      {isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp1a" color={sidesOf(m).a.colorDisp}/>}
                    </div>
                    <div style={{display:"flex",gap:6,alignItems:"center"}}>
                      <span style={{fontSize:12,color:sidesOf(m).b.colorDisp,fontWeight:800,fontFamily:"var(--mono)",width:pickTeams?24:10,flexShrink:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pickTeams?sidesOf(m).b.short:"B"}</span>
                      <PSel di={di} matchId={m.id} field="player2a" side="B" isScramble={isScramble} format={m.format||r.format}/>
                      {!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2a" color={sidesOf(m).b.colorDisp}/>}
                      {!isSingles&&<PSel di={di} matchId={m.id} field="player2b" side="B" isScramble={isScramble} format={m.format||r.format}/>}
                      {!isSingles&&!isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2b" color={sidesOf(m).b.colorDisp}/>}
                      {isScramble&&<HcpStepper di={di} matchId={m.id} field="hcp2a" color={sidesOf(m).b.colorDisp}/>}
                    </div>
                    {isScramble&&<div style={{fontSize:12,color:MUTED,marginTop:4,fontFamily:"var(--mono)"}}>Team HCP (lowest = 0)</div>}
                    {!isScramble&&<div style={{fontSize:12,color:MUTED,marginTop:4,fontFamily:"var(--mono)"}}>HCP · lowest = 0{r.format==="Shamble"?` · ${SHAMBLE_ALLOWANCE*100}% allowance`:""}</div>}
                    {!isSingles&&r.format!=="Scramble"&&(
                      <label style={{display:"flex",alignItems:"center",gap:6,marginTop:8,paddingTop:8,borderTop:`1px solid ${BORDER}`,fontSize:12,color:isScramble?"var(--gold-text)":MUTED,fontWeight:700,cursor:"pointer"}}>
                        <input type="checkbox" checked={isScramble} onChange={e=>setScramble(di,m.id,e.target.checked)}
                          style={{width:16,height:16,margin:0,accentColor:GOLD,cursor:"pointer"}}/>
                        Play this match as a scramble{isScramble?" · no strokes unless you set team HCPs":""}
                      </label>
                    )}
                  </div>
                  );
                })}
                <button onClick={()=>addMatch(di,ri)} style={{width:"100%",padding:"8px",background:"none",border:`1px solid ${BORDER}`,borderRadius:8,color:MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>+ ADD MATCH</button>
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
        <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",padding:"8px 0"}}>No players found. Add players first.</div>
      )}
      {allPlayers.map(name => {
        const isOn = adminPlayers.includes(name);
        return (
          <div key={name} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${BORDER}`}}>
            <div style={{fontSize:14,color:TEXT,fontWeight:600}}>{name}</div>
            <button onClick={()=>toggle(name)}
              style={{padding:"5px 16px",background:isOn?GOLD:"none",border:`1px solid ${isOn?GOLD:BORDER}`,borderRadius:8,color:isOn?"#000":MUTED,fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"var(--mono)"}}>
              {isOn?"ADMIN":"player"}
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
          <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:8}}>{day.label?.toUpperCase()}</div>
          {day.matches.length===0&&<div style={{fontSize:12,color:MUTED,padding:"8px 0"}}>No matches yet.</div>}
          {day.matches.map(m=>(
            <button key={m.id} onClick={()=>onOpenMatch(di,m)}
              style={{width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,color:TEXT,fontSize:12,cursor:"pointer",marginBottom:6,textAlign:"left"}}>
              <div>
                <div style={{fontWeight:700}}>{m.player1a||"—"}{m.player1b?` & ${m.player1b}`:""}</div>
                <div style={{color:MUTED,fontSize:12}}>vs {m.player2a||"—"}{m.player2b?` & ${m.player2b}`:""}</div>
              </div>
              <div style={{fontSize:14}}>✏️</div>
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
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, MUTED2, theme, toggle, design, setDesignScope, setStyleId, styleId } = useTheme();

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
  // Trial styles (src/design) apply to Standings and score entry only.
  useEffect(()=>{ setDesignScope(tab==="scoreboard"||!!activeMatch||!!activeGroup); },[tab,activeMatch,activeGroup]);
  useEffect(()=>()=>setDesignScope(false),[]);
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

  const totalMatches = days.reduce((s,d)=>s+d.matches.length,0);
  const doneMatches  = days.reduce((s,d)=>s+d.matches.filter(m=>["complete","halved"].includes(computeMatchStatus(m.scores,undefined,undefined,m.startHole||0,d.rounds?.[m.roundIdx??0]?.totalHoles||18).state)).length,0);
  const winner = winnerTeam?.name || null;
  const projWinner = projWinnerTeam?.name || null;
  // The same count Home shows (utils/board.js): a match missing a hole is still live.
  const liveCount = countLive(days);

  useEffect(()=>{
    if (winner&&!prevWinnerRef.current&&!confettiFired.current){
      confettiFired.current=true;
      confetti({particleCount:200,spread:120,origin:{y:0.35},colors:[winnerTeam?.color||GOLD,winnerTeam?.colorDisp||GOLD,"#C4A44A","#fff"]});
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
        setMatchCelebration({label:s.longLabel,sublabel:s.sublabel||(s.state==="halved"?"½ pt each":"1 point"),color});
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
    const bone=(h,extra)=>({height:h,borderRadius:10,background:"var(--panel-f)",animation:"shimmer 1.4s ease-in-out infinite",...extra});
    return (
      <div style={{minHeight: "var(--page-h)", boxSizing: "border-box"}}><LiveBackground/>
        <div style={{padding:"16px 14px",display:"flex",alignItems:"center",gap:10}}><div style={bone(24,{width:24,borderRadius:6})}/><div style={bone(18,{width:160})}/></div>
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
        <div style={{width:"100%",maxWidth:360,background:CARD,border:`1px solid ${BORDER}`,borderRadius:18,padding:24,textAlign:"center"}}>
          <div style={{fontSize:20,fontWeight:900,color:"var(--gold-text)",fontFamily:"var(--mono)",letterSpacing:1,marginBottom:6}}>{meta.name}</div>
          <div style={{fontSize:12,color:MUTED,marginBottom:16}}>Enter the cup's invite code to join. The organiser can share it from the cup's admin page.</div>
          <input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==="Enter")submitJoin();}}
            placeholder="INVITE CODE" autoCapitalize="characters"
            style={{width:"100%",padding:"12px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,color:TEXT,fontSize:16,fontFamily:"var(--mono)",letterSpacing:1.5,textAlign:"center",outline:"none",boxSizing:"border-box"}}/>
          {joinError&&<div style={{fontSize:12,color:"#e74c3c",marginTop:8}}>{joinError}</div>}
          <button onClick={submitJoin} disabled={joining||!joinCode.trim()}
            style={{width:"100%",marginTop:12,padding:"12px",background:GOLD,border:"none",borderRadius:10,color:"#000",fontWeight:900,fontSize:14,cursor:"pointer",fontFamily:"var(--mono)",opacity:joining||!joinCode.trim()?0.5:1}}>
            {joining?"JOINING…":"JOIN CUP"}
          </button>
          <button onClick={()=>nav("/")} style={{width:"100%",marginTop:10,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:10,color:MUTED,fontSize:12,cursor:"pointer"}}>← Back to home</button>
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
            <div style={{fontSize:24,fontWeight:900,color:"var(--gold-text)",fontFamily:"var(--mono)",letterSpacing:1}}>{meta.name}</div>
            <div style={{fontSize:12,color:MUTED,marginTop:6,display:"flex",flexWrap:"wrap",justifyContent:"center",alignItems:"center",gap:4}}>
              {teams.map((t,i)=>(
                <span key={t.id}>
                  {i>0&&<span style={{color:MUTED}}>{twoTeam?" vs ":" · "}</span>}
                  <span style={{color:t.colorDisp,fontWeight:700}}>{t.name}</span>
                </span>
              ))}
            </div>
          </div>
          <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:18,padding:24}}>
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
                  style={{minHeight:44,padding:"0 12px",background:hl?`${GOLD}26`:CARD2,border:`1px solid ${hl?GOLD:BORDER}`,borderRadius:10,color:TEXT,fontSize:14,fontWeight:hl?800:600,cursor:"pointer",textAlign:"left"}}>
                  {hl?`Continue as ${name} →`:name}
                </button>
              );
              return (<>
                {suggested&&!q&&<div style={{display:"flex",flexDirection:"column",marginBottom:12}}>{btn(suggested,true)}</div>}
                {uniquePlayers.length>6&&(
                  <input value={whoQuery} onChange={e=>setWhoQuery(e.target.value)} placeholder="Search your name" aria-label="Search players"
                    style={{width:"100%",boxSizing:"border-box",minHeight:44,padding:"0 12px",marginBottom:12,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,color:TEXT,fontSize:16,outline:"none"}}/>
                )}
                {groups.map(g=>(
                  <div key={g.key} style={{marginBottom:12}}>
                    {g.label&&groups.length>0&&<div style={{fontSize:12,fontWeight:800,color:g.color||MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:6}}>{g.label.toUpperCase()}</div>}
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>{g.names.map(n=>btn(n,false))}</div>
                  </div>
                ))}
                {shown.length===0&&<div style={{fontSize:12,color:MUTED,textAlign:"center"}}>No player matches “{whoQuery}”.</div>}
              </>);
            })()}
            <button onClick={()=>nav("/")} style={{width:"100%",marginTop:16,minHeight:44,background:"none",border:`1px solid ${BORDER}`,borderRadius:10,color:MUTED,fontSize:12,cursor:"pointer"}}>← Back to home</button>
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
                  const stColor={pending:MUTED,live:"#4caf50",complete:st.leader==="A"?sides.teamAColorDisp:sides.teamBColorDisp,halved:"var(--muted-b)",extra:GOLD,gap:"#e67e22"}[st.state];
                  return (
                    <div style={{padding:"8px 6px 10px",background:"var(--panel-a)",animation:"fadeIn .18s ease-out"}}>
                      <div style={{marginBottom:8}}><HoleStrip match={m} teams={teams} round={r}/></div>
                      <HoleByHoleTable match={m} course={getCourse(boardDay,m)} totalHoles={r?.totalHoles||18}
                        teamAColor={sides.teamAColor} teamBColor={sides.teamBColorDisp}
                        longLabel={st.longLabel} sublabel={st.sublabel}
                        meta={[m.teeTime,(m.startHole||0)?`starts on hole ${(m.startHole||0)+1}`:null].filter(Boolean).join(" · ")}
                        statusColor={stColor}/>
                      {canEdit(boardDayIdx,m.id)&&(
                        <button onClick={()=>{setExpandedMatch(null);openForScoring(boardDayIdx,m.id);}}
                          style={{width:"100%",marginTop:8,padding:"11px",background:`linear-gradient(135deg,${GOLD},${GOLD}cc)`,border:"none",borderRadius:10,color:"var(--on-gold)",fontWeight:900,fontSize:12,cursor:"pointer",letterSpacing:1,fontFamily:"var(--mono)"}}>
                          ENTER SCORES →
                        </button>
                      )}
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

  // The big score / leaderboard. `desk`: the desktop left column, which never collapses.
  const scorePanel = desk => (<>
        {/* 2 teams: the big left-vs-right banner, each side filled with its color. */}
        {meta.eventType!=="live_match"&&twoTeam&&(()=>{
          const [a,b]=teams, pa=ptsOf(a.id), pb=ptsOf(b.id);
          const side=(t,p,right)=>(
            <div style={{flex:1,minWidth:0,background:t.color,boxShadow:teamOutline(t.color,theme),padding:"8px 12px",display:"flex",flexDirection:"column",justifyContent:"center",alignItems:right?"flex-end":"flex-start"}}>
              <div style={{fontSize:14,fontWeight:700,color:contrastText(t.color),opacity:0.9,maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.name}</div>
              <div key={p.actual} style={{fontSize:32,fontWeight:800,color:contrastText(t.color),fontFamily:"var(--mono)",lineHeight:1.05,animation:"pop .45s ease-out"}}>{fmt(p.actual)}</div>
            </div>
          );
          return (
            <div style={{display:"flex",alignItems:"stretch",minHeight:72}}>
              {side(a,pa,false)}
              <button onClick={()=>setScoreDetail(o=>!o)} aria-label="Score details" style={{flexShrink:0,minWidth:92,background:CARD,border:"none",padding:"4px 8px",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:2}}>
                {winner?<span style={{fontSize:12,fontWeight:800,color:"var(--gold-text)"}}>FINAL</span>:<>
                  <span style={{fontSize:12,color:MUTED}}>{fmt(winTarget)} to win</span>
                  <span style={{fontSize:14,fontWeight:800,fontFamily:"var(--mono)",color:TEXT}}>{fmt(pa.proj)}–{fmt(pb.proj)}</span>
                  <span style={{fontSize:12,color:MUTED}}>projected</span>
                </>}
              </button>
              {side(b,pb,true)}
            </div>
          );
        })()}

        {/* 3-4 teams: one row of equal tiles in each team's color, sorted by points
            once scoring starts, with how far each trails the leader. Tap for more. */}
        {meta.eventType!=="live_match"&&!twoTeam&&(()=>{
          const rows=anyScore?teamRows:teams.map(t=>teamRows.find(r=>r.team.id===t.id));
          const top=Math.max(...teamRows.map(r=>r.actual));
          return (
            <button onClick={()=>setScoreDetail(o=>!o)} aria-label="Standings details" aria-expanded={scoreDetail}
              style={{display:"grid",gridTemplateColumns:`repeat(${rows.length},1fr)`,width:"100%",border:"none",padding:0,background:"none",cursor:"pointer",textAlign:"left"}}>
              {rows.map(r=>{
                const ink=contrastText(r.team.color), g=gaps[r.team.id];
                return (
                  <div key={r.team.id} style={{minWidth:0,height:60,boxSizing:"border-box",background:r.team.color,boxShadow:teamOutline(r.team.color,theme),padding:g?.clinched&&anyScore?"4px 8px":"6px 8px",display:"flex",flexDirection:"column",justifyContent:"space-between"}}>
                    <div style={{display:"flex",justifyContent:"space-between",gap:4,minWidth:0}}>
                      <span style={{fontSize:12,fontWeight:700,color:ink,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",minWidth:0}}>{r.team.name}</span>
                    </div>
                    <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:4}}>
                      <span key={r.actual} style={{fontSize:24,fontWeight:800,color:ink,fontFamily:"var(--mono)",lineHeight:1,animation:"pop .45s ease-out"}}>{fmtPts(r.actual)}</span>
                      {anyScore&&!g?.clinched&&r.actual<top&&<span style={{fontSize:12,fontWeight:700,color:ink,opacity:0.85,fontFamily:"var(--mono)"}}>−{fmtPts(top-r.actual)}</span>}
                    </div>
                    {anyScore&&g?.clinched&&<span style={{fontSize:12,fontWeight:800,color:ink,letterSpacing:0.5,lineHeight:1}}>CLINCHED</span>}
                  </div>
                );
              })}
            </button>
          );
        })()}

        {/* Tap the score for the detail: each team's max, projection and status. */}
        {meta.eventType!=="live_match"&&scoreDetail&&(
          <div style={{background:CARD,borderBottom:`1px solid ${BORDER}`,padding:"6px 12px 8px"}}>
            {(twoTeam?teams.map(t=>({...ptsOf(t.id),team:t})):teamRows).map(r=>{
              const g=gaps[r.team.id];
              return (
                <div key={r.team.id} style={{display:"flex",alignItems:"center",gap:8,minHeight:32,fontSize:13,color:TEXT}}>
                  <Swatch color={r.team.color}/>
                  <span style={{flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontWeight:600}}>{r.team.name}</span>
                  {g?.clinched&&<span style={{fontSize:12,fontWeight:800,color:"var(--gold-text)"}}>CLINCHED</span>}
                  {g?.out&&<span style={{fontSize:12,fontWeight:800,color:MUTED}}>OUT</span>}
                  <span style={{color:MUTED,fontSize:12,whiteSpace:"nowrap"}}>proj <b style={{color:TEXT,fontFamily:"var(--mono)"}}>{fmt(r.proj)}</b> · max <b style={{color:TEXT,fontFamily:"var(--mono)"}}>{fmt(r.ceiling)}</b></span>
                </div>
              );
            })}
            {twoTeam&&!winner&&<div style={{fontSize:12,color:MUTED,marginTop:2}}>{fmt(winTarget)} points wins the cup.</div>}
          </div>
        )}
  </>);

  // Your team's real color, for the initials button.
  const playerTeamFill=(()=>{
    const p=cupPlayers.find(x=>x.name===currentPlayer);
    const t=p&&teams.find(x=>x.id===p.team);
    if (t) return t.color;
    for(const d of days)for(const m of d.matches){
      const sd=cupSidesOf(m);
      if([m.player1a,m.player1b].includes(currentPlayer))return sd.teamAColor;
      if([m.player2a,m.player2b].includes(currentPlayer))return sd.teamBColor;
    }
    return "#556677";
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

  // A trial style picked: Standings in that style (design/DesignStandings.jsx).
  if (design&&tab==="scoreboard") return (
    <DesignStandings t={design} x={{
      goHome:()=>nav("/"), meta, liveCount, currentPlayer, initials:initialsOf(currentPlayer), playerTeamFill,
      menu:[
        {label:"Switch player",on:()=>setCurrentPlayer("")},
        {label:theme==="dark"?"Light mode":"Dark mode",on:toggle},
        ...(pushSupported?[{label:pushState==="on"?"Turn off notifications":"Turn on notifications",on:()=>togglePush(pushState!=="on")}]:[]),
        ...(isAdmin?[{label:"Cup settings",on:()=>{setTab("admin");setAdminSection(null);}}]:[]),
      ],
      twoTeam, teams, ptsOf, winner, winTarget, anyScore, teamRows, gaps,
      days, boardDay, boardDayIdx, autoDayIdx, setBoardDayOverride, dayName, teeMinutes,
      canEdit, filterDay, liveOnDay, boardFilter, setBoardFilter,
      expanded:expandedMatch, toggle:id=>setExpandedMatch(v=>v===id?null:id), detail:matchDetail, openForScoring,
      navTabs, tab, setTab, setStyleId,
    }}/>
  );

  return (
    <div style={{minHeight: "var(--page-h)", boxSizing: "border-box",color:TEXT,paddingBottom:60,fontFamily:"var(--sans)"}}>
      <LiveBackground/>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}@keyframes celebFade{to{opacity:0;pointer-events:none}}*{box-sizing:border-box;margin:0;padding:0}`}</style>

      {matchCelebration&&(
        <div style={{position:"fixed",inset:0,zIndex:1000,background:matchCelebration.color,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",animation:"celebFade 0.3s ease 1.2s forwards",pointerEvents:"none"}}>
          <div style={{fontSize:42,fontWeight:900,color:"#fff",fontFamily:"var(--mono)",letterSpacing:1.5,textAlign:"center",padding:"0 20px"}}>{matchCelebration.label}</div>
          <div style={{fontSize:24,color:"rgba(255,255,255,0.85)",fontFamily:"var(--mono)",marginTop:10}}>{matchCelebration.sublabel}</div>
        </div>
      )}

      {/* Header — cup logo + name top left, like old app */}
      <div style={{background:`linear-gradient(180deg,${CARD} 0%,${BG} 100%)`,borderBottom:`2px solid ${BORDER}`,position:"sticky",top:"env(safe-area-inset-top)",zIndex:100}}>
        {/* One row, 48px: back, logo, cup name (with the live count), and your
            initials, which open switch player, light/dark, notifications and settings. */}
        <div style={{display:"flex",alignItems:"center",gap:6,height:48,padding:"0 4px 0 0"}}>
          {/* The iOS app has no browser back button, so give a way out to the cup list. */}
          <button onClick={()=>nav("/")} aria-label="All cups" style={{background:"none",border:"none",color:MUTED,fontSize:24,lineHeight:1,cursor:"pointer",padding:0,minWidth:44,minHeight:44,display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>‹</button>
          {meta.logoUrl
            ? <img src={meta.logoUrl} alt="" style={{height:28,width:28,objectFit:"contain",borderRadius:4,flexShrink:0}}/>
            : <DormieMark size={28}/>}
          <div style={{flex:1,minWidth:0,display:"flex",alignItems:"baseline",gap:8}}>
            <span style={{fontSize:16,fontWeight:800,color:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",minWidth:0}}>{meta.name}</span>
            {liveCount>0&&<span title={`${liveCount} live`} style={{fontSize:12,fontWeight:700,color:"var(--live)",whiteSpace:"nowrap",flexShrink:0,display:"inline-flex",alignItems:"center",gap:4}}><span style={{width:7,height:7,borderRadius:"50%",background:"var(--live)",animation:"pulse 2s infinite"}}/>{liveCount} live</span>}
          </div>
          {offlineQueue.length>0&&<div title="Scores waiting to sync" style={{fontSize:12,color:"var(--warn)",fontFamily:"var(--mono)",fontWeight:700}}>⚡{offlineQueue.length}</div>}
          {syncStatus==="synced"&&<div style={{fontSize:12,color:"var(--live)"}}>✓</div>}
          <button onClick={()=>setAcctOpen(o=>!o)} aria-label={`${currentPlayer}: account menu`} aria-expanded={acctOpen}
            style={{minWidth:44,minHeight:44,background:"none",border:"none",padding:0,cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
            <span style={{width:34,height:34,borderRadius:"50%",background:playerTeamFill,color:contrastText(playerTeamFill),boxShadow:[teamOutline(playerTeamFill,theme),tab==="admin"?`0 0 0 2px ${GOLD}`:null].filter(x=>x&&x!=="none").join(", ")||"none",display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:800,letterSpacing:0.5}}>{initialsOf(currentPlayer)}</span>
          </button>
        </div>
        {acctOpen&&(
          <div onClick={()=>setAcctOpen(false)} style={{position:"fixed",inset:0,zIndex:290}}>
            <div onClick={e=>e.stopPropagation()} role="menu" style={{position:"fixed",top:"calc(env(safe-area-inset-top) + 52px)",right:"max(8px, calc((100vw - 1200px) / 2 + 8px))",minWidth:240,background:CARD,border:`1px solid ${BORDER}`,borderRadius:12,boxShadow:"0 10px 30px #0008",overflow:"hidden"}}>
              <div style={{padding:"10px 16px",fontSize:12,color:MUTED,borderBottom:`1px solid ${BORDER}`}}>Signed in as <b style={{color:TEXT}}>{currentPlayer}</b></div>
              {[
                {label:"Switch player",on:()=>setCurrentPlayer("")},
                {label:theme==="dark"?"Light mode":"Dark mode",on:toggle},
                pushSupported&&{label:pushState==="on"?"Turn off notifications":"Turn on notifications",on:()=>togglePush(pushState!=="on")},
                isAdmin&&{label:tab==="admin"?"Back to standings":"Cup settings",on:()=>{setTab(tab==="admin"?"scoreboard":"admin");setAdminSection(null);}},
              ].filter(Boolean).map((it,i)=>(
                <button key={i} role="menuitem" onClick={()=>{setAcctOpen(false);it.on();}}
                  style={{display:"block",width:"100%",minHeight:48,padding:"0 16px",textAlign:"left",background:"none",border:"none",borderTop:i?`1px solid ${BORDER}`:"none",color:TEXT,fontSize:14,fontWeight:600,cursor:"pointer"}}>{it.label}</button>
              ))}
            </div>
          </div>
        )}

        {winner&&<div style={{background:`${GOLD}22`,borderTop:`1px solid ${GOLD}44`,borderBottom:`1px solid ${GOLD}44`,padding:"7px",textAlign:"center"}}><div style={{fontSize:14,fontWeight:900,color:"var(--gold-text)",letterSpacing:1}}>🏆 {meta.eventType==="live_match"?"Match":"Cup"} winner: {winner}</div></div>}

        {/* One-time offer of notifications, until this phone says yes or no
            (the bell in the header changes it later). */}
        {pushSupported&&pushState===null&&(
          <div style={{display:"flex",alignItems:"center",gap:8,background:"var(--panel-c)",borderBottom:`1px solid ${BORDER}`,padding:"8px 10px"}}>
            <div style={{fontSize:16}}>🔔</div>
            <div style={{flex:1,fontSize:12,color:TEXT,lineHeight:1.35}}>Get notified as each match finishes, with standings at the end of every day.</div>
            <button onClick={()=>togglePush(true)} style={{fontSize:12,fontWeight:900,padding:"6px 10px",background:GOLD,border:"none",borderRadius:6,color:"#000",cursor:"pointer",fontFamily:"var(--mono)",whiteSpace:"nowrap"}}>TURN ON</button>
            <button onClick={()=>togglePush(false)} aria-label="No thanks" style={{fontSize:12,background:"none",border:"none",color:MUTED,cursor:"pointer",padding:"4px"}}>✕</button>
          </div>
        )}

        {/* Big scoreboard — cups only */}
        {/* The score: here in the pinned header on phones (and on desktop away
            from Standings); on desktop Standings it moves to the left column. */}
        <div className={tab==="scoreboard"?"score-head on-standings":"score-head"}>{scorePanel(false)}</div>
        {/* Live match status bar */}
        {meta.eventType==="live_match"&&(()=>{
          const lm=days[0]?.matches[0];
          const lmRound=days[0]?.rounds?.[lm?.roundIdx??0];
          const st=lm?computeMatchStatus(lm.scores,cup.teamAShort,cup.teamBShort,lm.startHole||0,lmRound?.totalHoles||18,lmRound?.pointValue||1,lmRound?.allowExtraHoles||false,lm.extra||[]):null;
          return (
            <div style={{display:"flex",alignItems:"stretch"}}>
              <div style={{flex:1,background:cup.teamAColor,padding:"8px 10px",minWidth:0}}>
                <div style={{fontSize:12,fontWeight:900,color:`${contrastText(cup.teamAColor)}cc`,letterSpacing:1,fontFamily:"var(--mono)",lineHeight:1.2,wordBreak:"break-word"}}>{cup.teamAName}</div>
              </div>
              <div style={{background:"var(--panel-c)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"6px 10px",borderLeft:`1px solid ${BORDER}`,borderRight:`1px solid ${BORDER}`,flexShrink:0,minWidth:80}}>
                {!st||st.state==="pending"?<div style={{fontSize:12,color:"var(--muted)",fontFamily:"var(--mono)",letterSpacing:1}}>NOT STARTED</div>:null}
                {st?.state==="live"&&<><div style={{fontSize:12,color:"var(--muted)",fontFamily:"var(--mono)"}}>THRU {st.holesPlayed}</div><div style={{fontSize:20,fontWeight:900,color:"#fff",fontFamily:"var(--mono)",lineHeight:1}}>{!st.leader?"AS":`${st.up}UP`}</div><div style={{width:5,height:5,borderRadius:"50%",background:"#4caf50",marginTop:3,animation:"pulse 1.5s infinite"}}/></>}
                {st?.state==="complete"&&<><div style={{fontSize:12,color:"var(--gold-text)",fontFamily:"var(--mono)",fontWeight:700}}>WIN</div><div style={{fontSize:14,fontWeight:900,color:"#fff",fontFamily:"var(--mono)"}}>{st.sublabel}</div></>}
                {st?.state==="halved"&&<div style={{fontSize:12,fontWeight:900,color:"var(--muted-b)",fontFamily:"var(--mono)"}}>HALVED</div>}
                {st?.state==="extra"&&<><div style={{fontSize:12,color:"var(--gold-text)",fontFamily:"var(--mono)",fontWeight:700}}>PLAYOFF</div><div style={{fontSize:12,fontWeight:900,color:"#fff",fontFamily:"var(--mono)"}}>{st.sublabel}</div></>}
              </div>
              <div style={{flex:1,background:cup.teamBColor,padding:"8px 10px",minWidth:0,textAlign:"right"}}>
                <div style={{fontSize:12,fontWeight:900,color:`${contrastText(cup.teamBColor)}cc`,letterSpacing:1,fontFamily:"var(--mono)",lineHeight:1.2,wordBreak:"break-word"}}>{cup.teamBName}</div>
              </div>
            </div>
          );
        })()}
        {/* Desktop: tabs stay at the top, inside the pinned header. */}
        <div className="tabs-top" style={{gap:4,padding:"6px 8px",background:CARD,borderBottom:`1px solid ${BORDER}`}}>
          {navTabs.map(([key,label,icon])=>(
            <button key={key} onClick={()=>setTab(key)} aria-current={tab===key?"page":undefined} style={{flex:1,padding:"10px 2px",minHeight:44,background:tab===key?`${GOLD}26`:"none",border:"none",borderRadius:8,boxShadow:tab===key?`inset 0 -2px 0 ${GOLD}`:"none",color:tab===key?"var(--gold-text)":MUTED,fontWeight:tab===key?800:600,fontSize:12,letterSpacing:0.5,cursor:"pointer",transition:"background .15s, color .15s",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}><Icon name={icon} size={16}/>{label}</button>
          ))}
        </div>
      </div>

      {/* Phones: the same tabs in a bar fixed to the bottom, in thumb reach. */}
      <nav className="tabs-bottom" aria-label="Cup sections" style={{position:"fixed",left:0,right:0,bottom:0,maxWidth:1200,margin:"0 auto",zIndex:150,background:"var(--glass-95)",backdropFilter:"blur(12px)",WebkitBackdropFilter:"blur(12px)",borderTop:`1px solid ${BORDER}`,paddingBottom:"env(safe-area-inset-bottom)"}}>
        {navTabs.map(([key,label,icon])=>(
          <button key={key} onClick={()=>{setTab(key);window.scrollTo({top:0});}} aria-current={tab===key?"page":undefined}
            style={{flex:1,minHeight:56,background:"none",border:"none",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,color:tab===key?"var(--gold-text)":MUTED,fontSize:12,fontWeight:tab===key?800:600}}>
            <Icon name={icon} size={20} strokeWidth={tab===key?2.4:2}/>{label}
          </button>
        ))}
      </nav>

      <div key={tab} className="tab-body" style={{padding:tab==="scoreboard"?"0 10px":"12px 10px 0",animation:"fadeIn .18s ease-out"}}>

        {/* SCOREBOARD TAB */}
        {tab==="scoreboard"&&(()=>{
          // Your match for this day; with two (a 36-hole day), the live one, else the next, else the last.
          const mineAll=(boardDay?.matches||[]).filter(m=>[m.player1a,m.player1b,m.player2a,m.player2b].includes(currentPlayer)).sort((a,b)=>teeMinutes(a.teeTime)-teeMinutes(b.teeTime));
          const stOf=m=>{const r=boardDay.rounds?.[m.roundIdx??0]||{};return computeMatchStatus(m.scores,"A","B",m.startHole||0,r.totalHoles||18).state;};
          const mine=mineAll.find(m=>["live","gap","extra"].includes(stOf(m)))||mineAll.find(m=>stOf(m)==="pending")||mineAll[mineAll.length-1];
          const mineRound=mine&&boardDay.rounds?.[mine.roundIdx??0];
          const mineLive=mine&&countLive([{...boardDay,matches:[mine]}])>0;
          const showScore=mine&&(boardDayIdx===autoDayIdx||mineLive)&&canEdit(boardDayIdx,mine.id);
          // Filters: light pills, 44px tall to tap, in a row that fades at an edge with more to see.
          const chip=(key,label,color)=>(
            <button key={key} onClick={()=>setBoardFilter(key)} aria-pressed={boardFilter===key}
              style={{minHeight:44,padding:"0 2px",background:"none",border:"none",cursor:"pointer",flexShrink:0}}>
              <span style={{display:"inline-flex",alignItems:"center",gap:6,height:30,padding:"0 12px",borderRadius:15,border:`1px solid ${boardFilter===key?GOLD:BORDER}`,background:boardFilter===key?`${GOLD}22`:"transparent",color:boardFilter===key?"var(--gold-text)":MUTED,fontSize:12,fontWeight:700,whiteSpace:"nowrap"}}>
                {color&&<Swatch color={color} size={9}/>}{label}
              </span>
            </button>
          );
          return (
          <div>
            {/* Days: plain text tabs with an underline, 44px to tap. */}
            {days.length>1&&<div role="tablist" style={{display:"flex",margin:"8px 0 4px",borderBottom:`1px solid ${BORDER}`}}>
              {days.map((d,i)=>(
                <button key={i} role="tab" aria-selected={boardDayIdx===i} onClick={()=>setBoardDayOverride(i)}
                  style={{flex:1,minHeight:44,background:"none",border:"none",borderBottom:`2px solid ${boardDayIdx===i?GOLD:"transparent"}`,marginBottom:-1,color:boardDayIdx===i?"var(--gold-text)":MUTED,fontWeight:boardDayIdx===i?800:600,fontSize:14,cursor:"pointer"}}>
                  {dayName(d.label)||`Day ${i+1}`}
                </button>
              ))}
            </div>}
          {styleSeen()&&<StyleSwitcher t={null} x={{setStyleId}}/>}
          {/* Desktop: two columns, the score and your match on the left, every match
              on the right. Phones: one column, in the same order. */}
          <div className="standings-grid">
            <aside className="standings-left">
              <div className="desk-only" style={{borderRadius:12,overflow:"hidden",border:`1px solid ${BORDER}`,marginBottom:12}}>{scorePanel(true)}</div>
              {/* Your own match first, so it's never a scroll away. */}
              {mine&&(
                <div style={{margin:"4px 0 6px"}}>
                  <div style={{fontSize:12,fontWeight:800,color:"var(--gold-text)",letterSpacing:1,padding:"0 2px 4px"}}>YOUR MATCH{mineAll.length>1?` · ${mineAll.indexOf(mine)+1} of ${mineAll.length}`:""}</div>
                  <div data-pinned style={{borderRadius:12,overflow:"hidden",border:`2px solid ${GOLD}`,background:CARD}}>
                    <MatchRow match={mine} teams={teams} onOpen={mid=>setExpandedMatch(x=>x===`p${mid}`?null:`p${mid}`)} round={mineRound} divider={expandedMatch===`p${mine.id}`||showScore}/>
                    {expandedMatch===`p${mine.id}`&&matchDetail(boardDay,boardDayIdx,mine)}
                    {/* Score: a full-width strip inside the card, on match day or while live. */}
                    {showScore&&<button onClick={()=>openForScoring(boardDayIdx,mine.id)} style={{display:"block",width:"100%",minHeight:44,background:`${GOLD}26`,border:"none",color:"var(--gold-text)",fontSize:14,fontWeight:800,cursor:"pointer"}}>Score this match →</button>}
                  </div>
                </div>
              )}
            </aside>
            <div className="standings-right">
              {boardDay&&boardDay.matches.length>0&&(
                <div style={{display:"flex",alignItems:"center",gap:2,margin:"0 0 2px"}}>
                  {chip("all","All")}
                  {chip("live",`Live${liveOnDay(boardDay)?` · ${liveOnDay(boardDay)}`:""}`)}
                  {/* 3-4 teams: one Team menu, full names in scoreboard order. */}
                  {!twoTeam&&(()=>{
                    const order=(anyScore?teamRows.map(r=>r.team):teams);
                    const sel=order.find(t=>t.id===boardFilter);
                    return (
                      <label style={{minHeight:44,display:"inline-flex",alignItems:"center",padding:"0 2px",cursor:"pointer",flexShrink:1,minWidth:0}}>
                        <span style={{position:"relative",display:"inline-flex",alignItems:"center",gap:6,height:30,padding:"0 28px 0 12px",borderRadius:15,border:`1px solid ${sel?GOLD:BORDER}`,background:sel?`${GOLD}22`:"transparent",color:sel?"var(--gold-text)":MUTED,fontSize:12,fontWeight:700,whiteSpace:"nowrap",maxWidth:"100%",overflow:"hidden"}}>
                          {sel&&<Swatch color={sel.color} size={9}/>}<span style={{overflow:"hidden",textOverflow:"ellipsis"}}>{sel?sel.name:"Team"}</span>
                          <span aria-hidden style={{position:"absolute",right:10,fontSize:10}}>▼</span>
                          <select value={sel?sel.id:""} onChange={e=>setBoardFilter(e.target.value||"all")} aria-label="Show one team's matches"
                            style={{position:"absolute",inset:0,opacity:0,cursor:"pointer",width:"100%"}}>
                            <option value="">All teams</option>
                            {order.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </span>
                      </label>
                    );
                  })()}
                </div>
              )}
              {boardDay&&(
                <DayBlock day={filterDay(boardDay)} dayIdx={boardDayIdx} contests={contests} teams={teams}
                  onOpen={mid=>setExpandedMatch(x=>x===mid?null:mid)}
                  canEdit={()=>true}
                  expandedId={expandedMatch}
                  renderDetail={m=>matchDetail(boardDay,boardDayIdx,m)}
                  warmupScores={warmupScores} teamColorOf={playerColorOf} canScoreWarmup={canScoreWarmup}
                  onOpenWarmup={(ri,gi)=>setActiveWarmup({dayIdx:boardDayIdx,roundIdx:ri,groupIdx:gi})}/>
              )}
              {boardDay&&boardFilter!=="all"&&filterDay(boardDay).matches.length===0&&(
                <div style={{textAlign:"center",fontSize:12,color:MUTED,margin:"-4px 0 10px"}}>{boardFilter==="live"?"No matches are live right now.":"No matches for this team today."}</div>
              )}
              {boardDay&&boardDay.matches.length>0&&(
                <div style={{textAlign:"center",fontSize:12,color:MUTED,marginTop:-4}}>Tap a match to see it hole by hole</div>
              )}
            </div>
          </div>
          </div>
          );
        })()}

        {/* MY MATCH TAB */}
        {tab==="matches"&&(
          <div>
            {/* Admins score any match from here: pick it, then enter scores as usual. */}
            {isAdmin&&(
              <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:"10px 12px",marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:6}}>ADMIN · CHOOSE A MATCH TO SCORE</div>
                <select value={pickedMatch?adminPick:""} onChange={e=>setAdminPick(e.target.value||null)}
                  style={{width:"100%",padding:"10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none"}}>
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
              <div style={{textAlign:"center",padding:"40px 20px",color:MUTED,fontSize:12}}>{isAdmin?"Choose a match above to enter its scores.":"You are not in any match."}</div>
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
                  <div style={{fontSize:12,color:MUTED,fontWeight:700,letterSpacing:1,margin:"0 2px 8px"}}>{(dayName(d.label)||`Day ${shownMatch.dayIdx+1}`).toUpperCase()}{mineHere.length>1?` · ${mineHere.length} MATCHES`:""}</div>
                  {mineHere.map(m=>{
                    const round=d.rounds?.[m.roundIdx??0];
                    const st=computeMatchStatus(m.scores,"A","B",m.startHole||0,round?.totalHoles||18,round?.pointValue||1,round?.allowExtraHoles||false,m.extra||[]);
                    const companion=m.companionId?d.matches.find(x=>x.id===m.companionId):null;
                    const label=st.state==="pending"?"Start scoring":["complete","halved"].includes(st.state)?"Open scorecard":"Enter scores";
                    return (
                      <div key={m.id} style={{background:CARD,border:`2px solid ${GOLD}`,borderRadius:14,overflow:"hidden",marginBottom:12}}>
                        <div style={{display:"flex",justifyContent:"space-between",padding:"8px 12px 0",fontSize:12,color:MUTED}}>
                          <span>{round?.format||"Match"}{d.rounds?.length>1?` · Round ${(m.roundIdx??0)+1}`:""}</span>
                          <span>{m.teeTime?clockTime(m.teeTime):""}{companion?` · with ${shortName(companion.player1a)} v ${shortName(companion.player2a)}`:""}</span>
                        </div>
                        <MatchRow match={m} teams={teams} canEdit={false} round={round} size="lg" divider={false}/>
                        <div style={{padding:"0 12px 10px"}}><HoleStrip match={m} teams={teams} round={round}/></div>
                        <button onClick={()=>openForScoring(shownMatch.dayIdx,m.id)}
                          style={{display:"block",width:"100%",minHeight:52,background:GOLD,border:"none",color:"var(--on-gold)",fontWeight:800,fontSize:16,cursor:"pointer"}}>
                          {label}{companion?" for the group":""} →
                        </button>
                      </div>
                    );
                  })}
                  {meta.eventType!=="live_match"&&<div style={{textAlign:"center",fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>{doneMatches}/{totalMatches} matches complete</div>}
                  {meta.eventType==="live_match"&&meta.inviteCode&&(()=>{
                    const joinUrl=`https://dormie-golf.vercel.app/join/${meta.inviteCode}`;
                    return (
                      <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:16,marginTop:4}}>
                        <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:10}}>SHARE WITH SPECTATORS</div>
                        <CopyField value={joinUrl} title={meta.name}/>
                        {(()=>{
                          const watchUrl=`https://dormie-golf.vercel.app/watch/${cupId}`;
                          return (
                            <div style={{marginTop:14,paddingTop:14,borderTop:`1px solid ${BORDER}`}}>
                              <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:8}}>VIEW-ONLY LINK · no sign-in needed</div>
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
              <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:10}}>CUP LOGO</div>
                <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:10}}>
                  <div style={{width:56,height:56,background:CARD2,border:`1px solid ${BORDER}`,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0}}>
                    {meta.logoUrl?<img src={meta.logoUrl} alt="logo" style={{width:"100%",height:"100%",objectFit:"contain"}}/>:<div style={{fontSize:32}}>⛳</div>}
                  </div>
                  <div style={{flex:1,minWidth:0}}>
                    <label style={{display:"block",width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:MUTED,fontSize:12,cursor:"pointer",textAlign:"center",marginBottom:6}}>
                      📁 Upload image
                      <input type="file" accept="image/*" style={{display:"none"}} onChange={async e=>{
                        const file=e.target.files?.[0]; if(!file) return;
                        const reader=new FileReader();
                        reader.onload=async ev=>{ await update(ref(db,`cups/${cupId}/meta`),{logoUrl:ev.target.result}); };
                        reader.readAsDataURL(file);
                      }}/>
                    </label>
                    <input placeholder="…or paste image URL" defaultValue={meta.logoUrl?.startsWith("http")?meta.logoUrl:""}
                      onBlur={async e=>{const v=e.target.value.trim();if(v)await update(ref(db,`cups/${cupId}/meta`),{logoUrl:v});}}
                      style={{width:"100%",padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:12,outline:"none"}}/>
                  </div>
                </div>
                {meta.logoUrl&&<button onClick={async()=>await update(ref(db,`cups/${cupId}/meta`),{logoUrl:null})} style={{fontSize:12,background:"none",border:"none",color:"#e74c3c",cursor:"pointer",padding:0}}>Remove logo</button>}
              </div>

              {/* Invite code + link + QR */}
              {meta.inviteCode && (() => {
                const joinUrl = `https://dormie-golf.vercel.app/join/${meta.inviteCode}`;
                return (
                  <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:16,marginBottom:12}}>
                    <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:8}}>INVITE</div>
                    {/* Code display */}
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                      <div style={{flex:1,padding:"12px 14px",background:CARD2,borderRadius:8,fontFamily:"var(--mono)",fontSize:24,fontWeight:900,color:"var(--gold-text)",letterSpacing:4,textAlign:"center"}}>{meta.inviteCode}</div>
                      <button onClick={()=>navigator.clipboard?.writeText(meta.inviteCode)} style={{padding:"12px 14px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:"var(--gold-text)",fontSize:12,cursor:"pointer",fontWeight:700}}>Code</button>
                    </div>
                    {/* Share link */}
                    <div style={{marginBottom:12}}><CopyField value={joinUrl} title={`Join ${meta.name}`}/></div>
                    {/* QR code */}
                    <div style={{display:"flex",justifyContent:"center",padding:"12px 0 4px"}}>
                      <div style={{background:"#fff",borderRadius:10,padding:10,display:"inline-block"}}>
                        <QRCodeSVG value={joinUrl} size={160} bgColor="#ffffff" fgColor="#020c18" level="M"/>
                      </div>
                    </div>
                    <div style={{fontSize:12,color:MUTED,textAlign:"center",marginTop:8}}>Scan to join or share the link</div>
                  </div>
                );
              })()}

              {/* Cup Settings */}
              <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:12}}>TEAMS</div>
                {teams.map((t,ti)=>(
                  <div key={t.id} style={{marginBottom:16,paddingBottom:16,borderBottom:`1px solid ${BORDER}`}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                      <div style={{width:12,height:12,borderRadius:"50%",background:t.color,flexShrink:0}}/>
                      <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,flex:1}}>TEAM {ti+1}</div>
                      {teams.length>2&&(
                        <button onClick={()=>removeTeam(t)} title="Remove this team"
                          style={{background:"none",border:"none",color:"#e74c3c",cursor:"pointer",fontSize:16,lineHeight:1,padding:0}}>×</button>
                      )}
                    </div>
                    <div style={{display:"flex",gap:8,marginBottom:10}}>
                      <div style={{flex:2}}>
                        <div style={{fontSize:12,color:MUTED,marginBottom:4,fontWeight:700}}>FULL NAME</div>
                        <input defaultValue={t.name}
                          onBlur={e=>saveTeam(ti,{name:e.target.value.trim()||t.name})}
                          style={{width:"100%",padding:"7px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                      </div>
                      <div style={{flex:1}}>
                        <div style={{fontSize:12,color:MUTED,marginBottom:4,fontWeight:700}}>NICKNAME</div>
                        <input defaultValue={t.short} maxLength={8} placeholder="auto"
                          onBlur={e=>saveTeam(ti,{short:e.target.value.trim()||autoShort(t.name,t.id)})}
                          style={{width:"100%",padding:"7px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontFamily:"var(--mono)",fontWeight:700}}/>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                      {["#C8102E","#E53935","#1565C0","#003087","#1B5E20","#2E7D32","#E65100","#F57F17","#4A148C","#880E4F","#006064","#212121"].map(color=>(
                        <button key={color} onClick={()=>saveTeam(ti,{color})}
                          style={{width:28,height:28,background:color,border:t.color===color?`3px solid ${GOLD}`:"3px solid transparent",borderRadius:8,cursor:"pointer",flexShrink:0}}/>
                      ))}
                      <label style={{display:"flex",alignItems:"center",gap:4,cursor:"pointer",fontSize:12,color:MUTED}}>
                        <input type="color" value={t.color} onChange={e=>saveTeam(ti,{color:e.target.value})}
                          style={{width:28,height:28,border:"none",background:"none",cursor:"pointer",padding:0,borderRadius:8}}/>
                        custom
                      </label>
                    </div>
                  </div>
                ))}
                {teams.length<MAX_TEAMS&&(
                  <button onClick={addTeam}
                    style={{width:"100%",marginBottom:16,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:8,color:MUTED,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>
                    + ADD TEAM
                  </button>
                )}
                <div style={{marginBottom:16}}>
                  <div style={{fontSize:12,color:MUTED,marginBottom:6,fontWeight:700}}>FIRST ROUND DATE</div>
                  <div style={{fontSize:12,color:MUTED,marginBottom:8,lineHeight:1.4}}>Day 1 of the cup. The app uses this to show the right day's scoreboard automatically.</div>
                  <input type="date" value={meta.startDate||""} onChange={async e=>await update(ref(db,`cups/${cupId}/meta`),{startDate:e.target.value||null})}
                    style={{padding:"8px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:8,color:TEXT,fontSize:14,outline:"none",width:"100%",boxSizing:"border-box"}}/>
                </div>
              </div>

              {/* Admin sections grid */}
              <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:16,marginBottom:12}}>
                <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:12}}>MANAGE CUP</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {[
                    {label:"Players & Handicaps",icon:"👥",key:"players"},
                    {label:"Courses",icon:"🏌️",key:"courses"},
                    {label:"Rounds",icon:"📅",key:"rounds"},
                    {label:"Matchups",icon:"🤝",key:"matchups"},
                    {label:"Scores",icon:"✏️",key:"scores"},
                    {label:"Admins",icon:"🔐",key:"admins"},
                  ].map(({label,icon,key})=>(
                    <button key={key} onClick={()=>setAdminSection(key)}
                      style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6,padding:"14px 10px",background:CARD2,border:`1px solid ${BORDER}`,borderRadius:12,color:TEXT,fontSize:12,fontWeight:600,cursor:"pointer",textAlign:"center"}}>
                      <span style={{fontSize:24}}>{icon}</span>
                      <span style={{fontSize:12,color:MUTED,lineHeight:1.2}}>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Match score reset: destructive, so it stays folded away until asked for. */}
              <details style={{background:CARD,border:`1px solid #e74c3c55`,borderRadius:14,padding:"0 16px",marginBottom:12}}>
                <summary style={{minHeight:44,display:"flex",alignItems:"center",cursor:"pointer",fontSize:12,color:"#e74c3c",fontFamily:"var(--mono)",letterSpacing:1,fontWeight:800,listStyle:"none"}}>⚠ DANGER ZONE · RESET SCORES <span style={{marginLeft:"auto",color:MUTED,fontWeight:400}}>Show</span></summary>
                <div style={{paddingBottom:16}}>
                <div style={{fontSize:12,color:MUTED,marginBottom:10}}>Resetting clears a match's scores for everyone. It can't be undone.</div>
                {days.map((day,di)=>(
                  <div key={di} style={{marginBottom:di<days.length-1?12:0}}>
                    {days.length>1&&<div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",marginBottom:6}}>{day.label?.toUpperCase()}</div>}
                    {(day.rounds||[]).filter(isWarmup).flatMap(r=>(r.groups||[]).map((g,gi)=>(
                      <div key={`${r.id}-${gi}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${BORDER}`}}>
                        <div style={{fontSize:12,color:TEXT}}>Warmup{g.teeTime?` ${g.teeTime}`:""} · {(g.players||[]).map(n=>n.split(" ")[0]).join(", ")}</div>
                        <button onClick={async()=>{if(!confirm(`Reset warmup scores for this group?`))return;await update(ref(db,`cups/${cupId}/warmupScores/${r.id}`),Object.fromEntries((g.players||[]).map(n=>[warmupKey(n),null])));}}
                          style={{padding:"3px 8px",background:"none",border:"1px solid #e74c3c",borderRadius:6,color:"#e74c3c",fontSize:12,cursor:"pointer",fontFamily:"var(--mono)",flexShrink:0,marginLeft:8}}>
                          Reset
                        </button>
                      </div>
                    )))}
                    {day.matches.map(m=>(
                      <div key={m.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${BORDER}`}}>
                        <div style={{fontSize:12,color:TEXT}}>{m.player1a}{m.player1b?` & ${m.player1b}`:""} vs {m.player2a}{m.player2b?` & ${m.player2b}`:""}</div>
                        <button onClick={async()=>{if(!confirm(`Reset scores for this match?`))return;await set(ref(db,`cups/${cupId}/scores/m${m.id}`),null);}}
                          style={{padding:"3px 8px",background:"none",border:"1px solid #e74c3c",borderRadius:6,color:"#e74c3c",fontSize:12,cursor:"pointer",fontFamily:"var(--mono)",flexShrink:0,marginLeft:8}}>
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
            const players=isSingles
              ?[{name:m.player1a,gross:m.grossP1a,team:"A"},{name:m.player2a,gross:m.grossP2a,team:"B"}]
              :[{name:m.player1a,gross:m.grossP1a,team:"A"},{name:m.player1b,gross:m.grossP1b,team:"A"},{name:m.player2a,gross:m.grossP2a,team:"B"},{name:m.player2b,gross:m.grossP2b,team:"B"}];
            for (const p of players) {
              if (!p.name) continue;
              const grossArr=Array.isArray(p.gross)?p.gross:Array(18).fill(null);
              let toPar=0,holesPlayed=0;
              for (let i=0;i<18;i++) { if(grossArr[i]!==null){toPar+=grossArr[i]-(course.par?.[i]||4);holesPlayed++;} }
              // A player has a row per match, so a two-round day lists them twice; key rows by match.
              playerRows.push({key:`${m.id}-${p.name}`,roundIdx:m.roundIdx??0,name:p.name,team:p.team,gross:grossArr,toPar,holesPlayed,teeTime:m.teeTime,course});
            }
          }
          const multiRound=new Set(playerRows.map(r=>r.roundIdx)).size>1;
          // Best score to par first; players level to par share a position (utils/board.js).
          const started=rankPlayers(playerRows);
          const notStarted=playerRows.filter(r=>r.holesPlayed===0).sort((a,b)=>(a.teeTime||"").localeCompare(b.teeTime||""));
          const fmtPar=(n,p)=>p===0?"—":n===0?"E":n>0?`+${n}`:`${n}`;
          const parColor=(n,p)=>p===0?MUTED:n<0?"#4caf50":n===0?"var(--text)":n<=2?"var(--bogey-ink)":"var(--double-ink)";
          // Tiered by shape as well as color (see HoleByHoleTable): par plain, bogey a
          // soft tint, double or worse a solid red box, birdie a circle, eagle a double circle.
          const HoleScore=({gross,par})=>{
            const box={width:22,height:22,boxSizing:"border-box",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,margin:"0 auto"};
            if(gross===null) return <div style={{...box,fontSize:12,color:"var(--faint-b)"}}>·</div>;
            const d=gross-par;
            if(d<=-2) return <div style={{...box,borderRadius:"50%",border:"3px double #FFD700",fontWeight:900,color:"#FFD700"}}>{gross}</div>;
            if(d===-1) return <div style={{...box,borderRadius:"50%",border:"1.5px solid #4caf50",fontWeight:900,color:"var(--live)"}}>{gross}</div>;
            if(d===0) return <div style={{...box,fontWeight:700,color:"var(--text)"}}>{gross}</div>;
            if(d===1) return <div style={{...box,borderRadius:3,background:"var(--bogey-bg)",fontWeight:700,color:"var(--bogey-ink)"}}>{gross}</div>;
            return <div style={{...box,borderRadius:3,background:"var(--double-bg)",fontWeight:900,color:"#fff"}}>{gross}</div>;
          };
          const course=lbDay.rounds?.[0]?.course||lbDay.course||{par:Array(18).fill(4)};
          return (
            <div style={{paddingBottom:30}}>
              <div style={{display:"flex",gap:6,marginBottom:12}}>
                {days.map((d,i)=>(
                  <button key={i} onClick={()=>setBoardDayOverride(i)} style={{flex:1,padding:"7px 4px",minHeight:44,borderRadius:8,border:"none",background:boardDayIdx===i?`${GOLD}33`:CARD2,borderBottom:boardDayIdx===i?`2px solid ${GOLD}`:"2px solid transparent",color:boardDayIdx===i?GOLD:"var(--muted)",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"var(--mono)",letterSpacing:1}}>
                    {dayName(d.label).toUpperCase()||`DAY ${i+1}`}
                  </button>
                ))}
              </div>
              <div style={{fontSize:12,color:"var(--muted2)",fontWeight:700,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:10,}}>{lbDay.label?.toUpperCase()} · INDIVIDUAL SCORES</div>
              {started.length===0&&notStarted.length===0?(
                <div style={{textAlign:"center",padding:"40px 20px",color:"var(--muted)"}}><div style={{fontSize:24,marginBottom:8}}>⛳</div><div style={{fontSize:12}}>No scores entered yet</div></div>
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
                    const th={textAlign:"center",padding:"5px 1px",fontSize:12,color:"var(--muted)",fontFamily:"var(--mono)",borderBottom:`1px solid ${BORDER}`};
                    const sumTh={...th,padding:"5px 3px",color:"var(--muted2)",borderLeft:`1px solid ${BORDER}`};
                    // The POS + PLAYER cells stay put while the holes scroll under them.
                    const pin=(bg,left)=>({position:"sticky",left,zIndex:1,background:bg});
                    return (
                      <>
                        <div style={{display:"flex",background:CARD2,borderRadius:8,padding:3,marginBottom:8,gap:3}}>
                          {[["front","FRONT 9"],["back","BACK 9"],["total","TOTAL"]].map(([v,l])=>(
                            <button key={v} onClick={()=>setScoreView(v)} style={{flex:1,padding:"7px 0",border:"none",borderRadius:6,background:scoreView===v?`${GOLD}33`:"transparent",color:scoreView===v?"var(--gold-text)":"var(--muted2)",fontWeight:800,fontSize:12,fontFamily:"var(--mono)",letterSpacing:1,cursor:"pointer"}}>{l}</button>
                          ))}
                        </div>
                        <div style={{overflowX:"auto",WebkitOverflowScrolling:"touch",borderRadius:10,border:`1px solid ${BORDER}`}}>
                        <table style={{borderCollapse:"collapse",width:"100%",background:CARD,fontVariantNumeric:"tabular-nums"}}>
                          <thead>
                            <tr style={{background:"var(--panel-b)"}}>
                              <td style={{...th,...pin("var(--panel-b)",0),width:24,textAlign:"left",padding:"5px 6px"}}>POS</td>
                              <td style={{...th,...pin("var(--panel-b)",24),textAlign:"left",padding:"5px 6px"}}>PLAYER</td>
                              {holes.map(i=><td key={i} style={{...th,width:24}}>{i+1}</td>)}
                              {showOut&&<td style={sumTh}>OUT</td>}
                              {showIn&&<td style={sumTh}>IN</td>}
                              {showTot&&<td style={{...sumTh,color:"var(--text-b)",fontWeight:800}}>TOT</td>}
                              {showTot&&<td style={{...sumTh,color:"var(--text-b)",fontWeight:800}}>±PAR</td>}
                            </tr>
                            <tr style={{background:"var(--panel-a)"}}>
                              <td style={{...th,...pin("var(--panel-a)",0),fontSize:12}}></td>
                              <td style={{...th,...pin("var(--panel-a)",24),fontSize:12,textAlign:"left",padding:"3px 6px"}}>PAR</td>
                              {holes.map(i=><td key={i} style={{...th,color:"var(--muted2)",padding:"3px 1px"}}>{course.par[i]}</td>)}
                              {showOut&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(0,9)}</td>}
                              {showIn&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(9,18)}</td>}
                              {showTot&&<td style={{...sumTh,padding:"3px",fontWeight:700}}>{sumPar(0,18)}</td>}
                              {showTot&&<td style={{...sumTh,padding:"3px"}}></td>}
                            </tr>
                          </thead>
                          <tbody>
                            {started.map((row,ri)=>{
                              const bg=ri%2===0?CARD:CARD2;
                              const out=half(row,0,9), inn=half(row,9,18);
                              const sumCell=(h)=><td style={{textAlign:"center",padding:"4px 3px",borderLeft:`1px solid ${BORDER}`,fontSize:12,fontWeight:700,color:h.n>0?parColor(h.d,h.n):MUTED,fontFamily:"var(--mono)"}}>{h.n>0?h.v:"—"}</td>;
                              return (
                                <tr key={row.key} style={{background:bg,borderBottom:`1px solid ${BORDER}33`}}>
                                  <td style={{...pin(bg,0),padding:"8px 6px",fontSize:12,fontWeight:800,color:"var(--muted2)",fontFamily:"var(--mono)",whiteSpace:"nowrap"}}>{row.pos}</td>
                                  <td style={{...pin(bg,24),padding:"8px 4px 8px 6px",maxWidth:holes.length?92:150}}><div style={{fontSize:12,fontWeight:700,color:teamColorOf(row.team),whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{row.name}{multiRound&&<span style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",marginLeft:5}}>R{row.roundIdx+1}</span>}</div><div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>{row.holesPlayed>=18?"F":`thru ${row.holesPlayed}`}</div></td>
                                  {holes.map(i=><td key={i} style={{textAlign:"center",padding:"4px 1px"}}><HoleScore gross={row.gross[i]} par={row.course.par?.[i]||4}/></td>)}
                                  {showOut&&sumCell(out)}
                                  {showIn&&sumCell(inn)}
                                  {showTot&&<td style={{textAlign:"center",padding:"4px 3px",borderLeft:`1px solid ${BORDER}`,fontSize:12,fontWeight:800,color:parColor(row.toPar,row.holesPlayed),fontFamily:"var(--mono)"}}>{row.holesPlayed>0?row.gross.filter(g=>g!==null).reduce((a,b)=>a+b,0):"—"}</td>}
                                  {showTot&&<td style={{textAlign:"center",padding:"4px 4px",borderLeft:`1px solid ${BORDER}`,fontSize:12,fontWeight:900,color:parColor(row.toPar,row.holesPlayed),fontFamily:"var(--mono)",whiteSpace:"nowrap"}}>{fmtPar(row.toPar,row.holesPlayed)}</td>}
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
                    <div style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",letterSpacing:1,marginBottom:6}}>NOT STARTED</div>
                    {notStarted.map(r=>(
                      <div key={r.key} style={{display:"flex",justifyContent:"space-between",padding:"8px 10px",background:CARD,borderRadius:6,marginBottom:4}}>
                        <span style={{fontSize:12,fontWeight:700,color:teamColorOf(r.team)}}>{r.name}{multiRound&&<span style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)",marginLeft:5}}>R{r.roundIdx+1}</span>}</span>
                        <span style={{fontSize:12,color:MUTED,fontFamily:"var(--mono)"}}>{r.teeTime||"—"}</span>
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
