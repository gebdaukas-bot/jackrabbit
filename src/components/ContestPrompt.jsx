import { useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { CONTEST_LABEL, fmtFeet } from "../utils/contests";
import TeamChip from "./TeamChip";
import Icon from "./Icon";

// Shown after a group confirms a longest-drive or closest-to-the-pin hole: did
// anyone in the group beat the current leader? Asks about each contest on the
// hole in turn. `players` are the group's players ({ name, team, color });
// `current` maps contest type to its current leader (or nothing yet).
export default function ContestPrompt({ hole, types, players, current, onSubmit, onDone }) {
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED } = useTheme();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(null);
  const [feet, setFeet] = useState(10);
  const [inches, setInches] = useState(0);
  const [saving, setSaving] = useState(false);

  const type = types[step];
  const lead = current[type];
  const isCtp = type === "ctp";
  const total = feet * 12 + inches;
  // Closest to the pin has to actually be closer than the current best.
  const beats = !isCtp || !lead || total < lead.inches;

  const next = () => {
    setPicked(null); setFeet(10); setInches(0);
    if (step + 1 < types.length) setStep(step + 1); else onDone();
  };
  const save = async (p) => {
    setSaving(true);
    try { await onSubmit(type, { name: p.name, team: p.team, ...(isCtp ? { inches: total } : {}) }); }
    finally { setSaving(false); }
    next();
  };

  const stepper = (label, value, set, max) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <div style={{ fontSize: 12, color: MUTED }}>{label}</div>
      <div style={{ display: "flex", alignItems: "stretch", border: `1px solid ${BORDER}`, borderRadius: 2, overflow: "hidden" }}>
        <button aria-label={`One less ${label.toLowerCase()}`} onClick={() => set(Math.max(0, value - 1))} style={{ width: 52, height: 52, fontSize: 24, background: CARD2, border: "none", color: TEXT, cursor: "pointer" }}>−</button>
        <div style={{ width: 60, height: 52, display: "flex", alignItems: "center", justifyContent: "center", background: BG, fontSize: 24, fontWeight: 600, color: TEXT }}>{value}</div>
        <button aria-label={`One more ${label.toLowerCase()}`} onClick={() => set(Math.min(max, value + 1))} style={{ width: 52, height: 52, fontSize: 24, background: CARD2, border: "none", color: TEXT, cursor: "pointer" }}>+</button>
      </div>
    </div>
  );

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 400, background: "rgba(8,18,14,0.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div role="dialog" aria-label={CONTEST_LABEL[type]} style={{ width: "100%", maxWidth: 400, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 2, padding: "16px", animation: "fadeIn .2s ease-out" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 15, fontWeight: 600, color: TEXT }}>
          <Icon name={isCtp ? "pin" : "drive"} size={16} />{CONTEST_LABEL[type]} · Hole {hole + 1}
        </div>
        <div style={{ fontSize: 14, color: MUTED, marginTop: 6, textAlign: "center" }}>
          {lead ? <>Current: <span style={{ color: TEXT, fontWeight: 600 }}>{lead.name}</span>{isCtp ? <span style={{ color: TEXT, fontWeight: 600 }}> {fmtFeet(lead.inches)}</span> : null}</> : "No one has it yet."}
        </div>
        <div style={{ fontSize: 19, fontWeight: 600, color: TEXT, margin: "12px 0 14px", textAlign: "center" }}>
          {picked ? `How close was ${picked.name.split(" ")[0]}?`
            : lead ? (isCtp ? `Did you beat ${fmtFeet(lead.inches)}?` : "Did you outdrive it?")
            : `Who in your group ${isCtp ? "was closest" : "hit the longest drive"}?`}
        </div>

        {!picked && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {players.map(p => (
              <button key={p.name} disabled={saving} onClick={() => (isCtp ? setPicked(p) : save(p))}
                style={{ minHeight: 48, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, background: CARD2, border: `1px solid ${BORDER}`, borderRadius: 2, color: TEXT, fontSize: 15, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                <TeamChip color={p.color} />{p.name}
              </button>
            ))}
          </div>
        )}

        {picked && (
          <>
            <div style={{ display: "flex", justifyContent: "center", gap: 16 }}>
              {stepper("Feet", feet, setFeet, 200)}
              {stepper("Inches", inches, setInches, 11)}
            </div>
            {!beats && <div style={{ fontSize: 13, color: "var(--warn)", textAlign: "center", marginTop: 10 }}>That's not closer than {fmtFeet(lead.inches)}.</div>}
            <button disabled={!beats || saving} onClick={() => save(picked)}
              style={{ width: "100%", marginTop: 14, minHeight: 52, background: beats ? "var(--primary)" : CARD2, border: "none", borderRadius: 2, color: beats ? "var(--on-primary)" : MUTED, fontWeight: 600, fontSize: 16, cursor: beats ? "pointer" : "default" }}>
              {saving ? "Saving…" : `Save ${fmtFeet(total)} for ${picked.name.split(" ")[0]}`}
            </button>
          </>
        )}

        <button onClick={picked ? () => setPicked(null) : next}
          style={{ width: "100%", marginTop: 10, minHeight: 48, background: "none", border: `1px solid ${BORDER}`, borderRadius: 2, color: TEXT, fontSize: 15, fontWeight: 500, cursor: "pointer" }}>
          {picked ? "Back" : lead ? "No, nobody in our group did" : isCtp ? "Skip (nobody on the green)" : "Skip"}
        </button>
      </div>
    </div>
  );
}

// Shown when a group finishes the hole before a contest hole: what the mark is
// and who holds it, so they know what to aim for. Closest to the pin: the
// distance to beat, large; longest drive: the holder's name, large.
export function ContestHeadsUp({ hole, types, current, teams, onDone }) {
  const { CARD, BORDER, TEXT, MUTED } = useTheme();
  return (
    <div onClick={onDone} style={{ position: "fixed", inset: 0, zIndex: 400, background: "rgba(8,18,14,0.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div role="dialog" aria-label={`Up next, hole ${hole + 1}`} onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 400, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 2, padding: "16px", textAlign: "center", animation: "fadeIn .2s ease-out" }}>
        {types.map((t, i) => {
          const lead = current[t];
          const team = lead && teams.find(x => x.id === lead.team);
          return (
            <div key={t} style={{ ...(i ? { marginTop: 16, paddingTop: 16, borderTop: `1px solid ${BORDER}` } : {}) }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 15, fontWeight: 600, color: TEXT }}>
                <Icon name={t === "ld" ? "drive" : "pin"} size={16} />{CONTEST_LABEL[t]} · Hole {hole + 1}
              </div>
              {lead ? (
                <>
                  <div style={{ fontSize: 13, color: MUTED, marginTop: 16 }}>{t === "ctp" ? "Distance to beat" : "Drive to beat"}</div>
                  {t === "ctp"
                    ? <div className="serif" style={{ fontSize: 56, color: TEXT, lineHeight: 1.1, marginTop: 4 }}>{fmtFeet(lead.inches)}</div>
                    : <div style={{ fontSize: 28, fontWeight: 600, color: TEXT, lineHeight: 1.2, marginTop: 6 }}>{lead.name}</div>}
                  <div style={{ fontSize: 15, color: MUTED, marginTop: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                    {team && <TeamChip color={team.fill} />}
                    {t === "ctp" && <span style={{ color: TEXT, fontWeight: 600 }}>{lead.name}</span>}
                    {team ? <span>{team.name.replace(/^team\s+/i, "")}</span> : null}
                  </div>
                </>
              ) : (
                <>
                  <div className="serif" style={{ fontSize: 28, color: TEXT, marginTop: 14 }}>Up for grabs</div>
                  <div style={{ fontSize: 14, color: MUTED, marginTop: 6 }}>{t === "ctp" ? "Nobody's on the board yet. Get it close." : "Nobody's on the board yet. Let it rip."}</div>
                </>
              )}
            </div>
          );
        })}
        <button onClick={onDone} style={{ width: "100%", marginTop: 20, minHeight: 52, background: "var(--primary)", border: "none", borderRadius: 2, color: "var(--on-primary)", fontWeight: 600, fontSize: 16, cursor: "pointer" }}>Let's go</button>
      </div>
    </div>
  );
}
