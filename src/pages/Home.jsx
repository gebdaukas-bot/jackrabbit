import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { getTeams } from "../utils/teams";
import { joinCup } from "../utils/joinCup";
import { auth, signOut, db, ref, onValue, set, get, isNative } from "../firebase";
import { deleteUser, OAuthProvider, reauthenticateWithCredential, revokeAccessToken } from "firebase/auth";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { summarizeCup } from "../utils/cupSummary";
import { teamOutline } from "../utils/color";
import { DormieMark } from "../components/Icon";

export default function Home({ user }) {
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED, MUTED2, theme } = useTheme();
  const nav = useNavigate();
  const [cups, setCups] = useState([]);
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [accountError, setAccountError] = useState("");

  useEffect(() => {
    if (!user) return;
    const userRef = ref(db, `users/${user.uid}/cups`);
    const unsub = onValue(userRef, snap => {
      const data = snap.val();
      if (!data) { setCups([]); return; }
      // data is { cupId: { name, teams?, teamAName, teamBName, createdAt } }
      const list = Object.entries(data).map(([id, meta]) => ({ id, ...meta }));
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setCups(list);
    });
    return () => unsub();
  }, [user]);

  // Live summaries (score, status, where/when) for each cup in the list.
  const [summaries, setSummaries] = useState({});
  const cupIds = cups.map(c => c.id).join(",");
  useEffect(() => {
    if (!cupIds) return;
    const unsubs = cupIds.split(",").map(id => onValue(ref(db, `cups/${id}`), snap =>
      setSummaries(prev => ({ ...prev, [id]: summarizeCup(snap.val()) }))));
    return () => unsubs.forEach(u => u());
  }, [cupIds]);

  // The cup worth putting front and centre: one with matches live now, else the
  // newest one that isn't finished yet.
  const featured = cups.find(c => summaries[c.id]?.live > 0 && !summaries[c.id].past)
    || cups.find(c => summaries[c.id] && !summaries[c.id].past);

  const handleDelete = async (cupId) => {
    await set(ref(db, `users/${user.uid}/cups/${cupId}`), null);
    setConfirmDelete(null);
  };

  const handleSignOut = async () => {
    // Also clear the native Google/Apple session so the next sign-in can pick a different account.
    if (isNative) await FirebaseAuthentication.signOut().catch(() => {});
    await signOut(auth);
  };

  // Apple requires in-app account deletion. Shared cup data stays so the rest of the group keeps their results.
  const handleDeleteAccount = async () => {
    setAccountError("");
    try {
      // Apple also requires revoking Sign in with Apple on deletion. A fresh Apple
      // sign-in gives the authorization code to revoke with, and doubles as the
      // recent login deleteUser() needs.
      if (isNative && user.providerData.some(p => p.providerId === "apple.com")) {
        const { credential } = await FirebaseAuthentication.signInWithApple();
        await reauthenticateWithCredential(user, new OAuthProvider("apple.com").credential({ idToken: credential?.idToken, rawNonce: credential?.nonce }));
        if (credential?.authorizationCode) await revokeAccessToken(auth, credential.authorizationCode);
      }
      // Drop this account's notification sign-ups along with its cup list.
      const cups = (await get(ref(db, `users/${user.uid}/cups`))).val() || {};
      await Promise.all(Object.keys(cups).map(id => set(ref(db, `pushSubs/${id}/${user.uid}`), null).catch(() => {})));
      await set(ref(db, `users/${user.uid}`), null);
      await deleteUser(user);
      if (isNative) await FirebaseAuthentication.signOut().catch(() => {});
    } catch (e) {
      if (e.code === "auth/requires-recent-login") {
        setAccountError("For security, sign out and sign back in, then delete your account.");
      } else {
        setAccountError(e.message || "Couldn't delete your account. Try again.");
      }
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    setJoining(true);
    setJoinError("");
    try {
      nav(`/cup/${await joinCup(user, joinCode)}`);
    } catch (e) {
      setJoinError(e.message || "Something went wrong. Try again.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div style={{ minHeight: "var(--page-h)", boxSizing: "border-box", color: TEXT, background: "var(--bg)" }}>
      {/* Header: the app, then + (new cup, new match), light/dark, sign out. */}
      <header style={{ position: "sticky", top: "env(safe-area-inset-top)", zIndex: 50, background: "var(--bg)", borderBottom: `1px solid ${BORDER}` }}>
        <div className="fw-col" style={{ display: "flex", alignItems: "center", gap: 4, height: 52, padding: "0 4px 0 12px" }}>
          <DormieMark size={28} />
          <h1 className="serif" style={{ flex: 1, margin: "0 0 0 8px", fontSize: 20, color: TEXT }}>Dormie</h1>
          <button onClick={() => setNewOpen(o => !o)} aria-label="New cup or match" aria-expanded={newOpen}
            style={{ minWidth: 44, minHeight: 44, background: "var(--primary)", border: "none", borderRadius:2, color: "var(--on-primary)", fontSize: 24, fontWeight: 600, lineHeight: 1, cursor: "pointer" }}>+</button>
          <button onClick={handleSignOut} style={{ minHeight: 44, padding: "0 8px", background: "none", border: "none", color: MUTED, fontSize: 14, cursor: "pointer" }}>Sign out</button>
        </div>
        {newOpen && (
          <div onClick={() => setNewOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 290 }}>
            <div onClick={e => e.stopPropagation()} role="menu" style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 52px)", right: "max(12px, calc((100vw - 720px) / 2 + 12px))", minWidth: 220, background: CARD, borderRadius:2, overflow: "hidden" }}>
              {[["New cup", "/create", "A trip with teams, days and points"], ["New match", "/match", "One match, scored live"]].map(([label, to, sub], i) => (
                <button key={to} role="menuitem" onClick={() => { setNewOpen(false); nav(to); }}
                  style={{ display: "block", width: "100%", minHeight: 56, padding: "8px 16px", textAlign: "left", background: "none", border: "none", borderTop: i ? `1px solid ${BORDER}` : "none", cursor: "pointer" }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: TEXT }}>{label}</div>
                  <div style={{ fontSize: 13, color: MUTED }}>{sub}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="fw-col" style={{ padding: "16px 12px 32px" }}>
        {/* Featured: the live (or next) cup, right at the top. */}
        {featured && summaries[featured.id] ? (
          <FeaturedCup cup={featured} sum={summaries[featured.id]} onOpen={() => nav(`/cup/${featured.id}`)} />
        ) : (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 14, color: MUTED }}>Welcome back,</div>
            <div style={{ fontSize: 21, fontWeight:700, color: TEXT }}>{user.displayName?.split(" ")[0] || "friend"}</div>
          </div>
        )}

        {/* Join by code */}
        <div style={{ background: CARD, borderRadius:2, padding: 12, marginBottom: 24 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 8 }}>Join a cup</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} onKeyDown={e => e.key === "Enter" && handleJoin()}
              placeholder="Invite code" maxLength={8} aria-label="Invite code"
              style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "0 12px", background: "var(--bg)", border: "1px solid var(--divider)", borderRadius:2, color: TEXT, fontSize: 16, outline: "none" }} />
            <button onClick={handleJoin} disabled={joining} style={{ minHeight: 44, padding: "0 16px", background: "var(--primary)", border: "none", borderRadius:2, color: "var(--on-primary)", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              {joining ? "…" : "Join"}
            </button>
          </div>
          {joinError && <div style={{ fontSize: 13, color: "var(--danger)", marginTop: 8 }}>{joinError}</div>}
        </div>

        {/* Cups, grouped: live now, coming up, done (past-dated unfinished cups
            included). The featured cup above isn't listed again. */}
        {cups.length === 0 ? (
          <div style={{ background: CARD, borderRadius:2, padding: 24, textAlign: "center", color: MUTED, fontSize: 15 }}>
            No cups yet. Tap + to create one, or join with an invite code.
          </div>
        ) : (
          [["live", "Live", c => summaries[c.id]?.live > 0 && !summaries[c.id].past],
           ["upcoming", "Upcoming", c => !summaries[c.id] || (!summaries[c.id].live && !summaries[c.id].past)],
           ["past", "Past", c => summaries[c.id]?.past]].map(([key, label, test]) => {
            const list = cups.filter(c => c.id !== featured?.id && test(c));
            if (!list.length) return null;
            return (
              <section key={key} style={{ marginBottom: 24 }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: TEXT, margin: "0 0 8px" }}>{label}</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {list.map(cup => (
                    <div key={cup.id} style={{ position: "relative" }}>
                      {confirmDelete === cup.id ? (
                        <div style={{ background: CARD, borderRadius:2, padding: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <div style={{ fontSize: 14, color: TEXT, fontWeight: 600 }}>Remove “{cup.name}” from your list?</div>
                          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                            <button onClick={() => setConfirmDelete(null)} style={{ minHeight: 40, padding: "0 12px", background: "none", border: "1px solid var(--divider)", border: "none", borderRadius:2, color: TEXT, fontSize: 14, cursor: "pointer" }}>Cancel</button>
                            <button onClick={() => handleDelete(cup.id)} style={{ minHeight: 40, padding: "0 12px", background:"var(--danger-fill)", border: "none", borderRadius:2, color: "var(--on-danger)", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Remove</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button onClick={() => nav(`/cup/${cup.id}`)} style={{ width: "100%", textAlign: "left", background: CARD, border: "none", borderRadius:2, padding: "12px 48px 12px 12px", cursor: "pointer", color: TEXT }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                              <CupLogo url={summaries[cup.id]?.logoUrl} size={28} />
                              <div className="serif" style={{ fontSize: 17, color: TEXT, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cup.name}</div>
                              {cup.eventType === "live_match" && <span style={{ fontSize: 12, fontWeight: 600, color: MUTED }}>· Match</span>}
                            </div>
                            <CupCardBody cup={cup} sum={summaries[cup.id]} />
                          </button>
                          <button onClick={e => { e.stopPropagation(); setConfirmDelete(cup.id); }} aria-label={`Remove ${cup.name}`} style={{ position: "absolute", top: 4, right: 4, width: 44, height: 44, background: "none", border: "none", color: MUTED, fontSize: 18, cursor: "pointer" }}>×</button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })
        )}

        <div style={{ marginTop: 32, paddingTop: 16, borderTop: `1px solid ${BORDER}`, textAlign: "center", fontSize: 13 }}>
          {confirmDeleteAccount ? (
            <div>
              <div style={{ color: TEXT, marginBottom: 10 }}>Delete your Dormie account? Your cup list goes away; scores in shared cups stay for your group.</div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                <button onClick={() => { setConfirmDeleteAccount(false); setAccountError(""); }} style={{ minHeight: 40, padding: "0 12px", background: "none", border: `1px solid ${BORDER}`, borderRadius:2, color: MUTED, fontSize: 12, cursor: "pointer" }}>Cancel</button>
                <button onClick={handleDeleteAccount} style={{ minHeight: 40, padding: "0 12px", background:"var(--danger-fill)", border: "none", borderRadius:2, color: "var(--on-danger)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Delete account</button>
              </div>
              {accountError && <div style={{ color: "var(--danger)", marginTop: 10 }}>{accountError}</div>}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 16, justifyContent: "center" }}>
              <button onClick={() => nav("/privacy")} style={{ background: "none", border: "none", color: MUTED, fontSize: 13, minHeight: 44, cursor: "pointer" }}>Privacy policy</button>
              <button onClick={() => setConfirmDeleteAccount(true)} style={{ background: "none", border: "none", color: MUTED, fontSize: 13, minHeight: 44, cursor: "pointer" }}>Delete account</button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function LiveDot() {
  return <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: "var(--live)", animation: "pulse 1.5s infinite", marginRight: 6, verticalAlign: "middle" }} />;
}

// Team names with their points: "Eagles 2–4 Hawks" head to head, a points list
// with three or four teams. Half points as decimals.
function ScoreLine({ sum, big = false }) {
  const { TEXT, theme } = useTheme();
  const fmt = n => (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));
  const chip = t => <span style={{ display: "inline-block", width: 10, height: 10, borderRadius:2, background: t.fill, boxShadow: teamOutline(t.fill), margin: "0 6px 0 0", verticalAlign: "-1px" }} />;
  const pts = Object.fromEntries(sum.rows.map(r => [r.team.id, r.actual]));
  const size = big ? 16 : 14;
  if (sum.teams.length === 2) {
    const [a, b] = sum.teams;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: size, fontWeight: 600, color: TEXT, flexWrap: "wrap" }}>
        <span>{chip(a)}{a.name}</span>
        <span style={{ fontWeight:700, fontSize: big ? 21 : 16 }}>{fmt(pts[a.id])}–{fmt(pts[b.id])}</span>
        <span>{chip(b)}{b.name}</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: size, fontWeight: 600, color: TEXT }}>
      {sum.rows.map(r => <span key={r.team.id}>{chip(r.team)}{r.team.name.replace(/^team\s+/i, "")} <b style={{ fontWeight:700 }}>{fmt(r.actual)}</b></span>)}
    </div>
  );
}

function CupCardBody({ cup, sum }) {
  const { MUTED } = useTheme();
  if (!sum) return <div style={{ height: 34, borderRadius:2, background: "var(--stepper)", opacity: 0.6 }} />; // loading placeholder
  return (
    <>
      <div style={{ fontSize: 13, color: sum.live && !sum.past ? "var(--live)" : MUTED, marginBottom: 6, fontWeight: 600 }}>
        {sum.live > 0 && !sum.past && <LiveDot />}{sum.live > 0 && !sum.past ? `${sum.live} live · ` : ""}{sum.unfinished ? <span style={{ color: "var(--warn)" }}>Unfinished</span> : sum.status}
      </div>
      {cup.eventType !== "live_match" && <ScoreLine sum={sum} />}
      {sum.place && <div style={{ fontSize: 13, color: MUTED, marginTop: 6 }}>{sum.place}</div>}
    </>
  );
}

function FeaturedCup({ cup, sum, onOpen }) {
  const { MUTED, TEXT, CARD } = useTheme();
  return (
    <button onClick={onOpen} style={{ width: "100%", textAlign: "left", marginBottom: 16, padding: 16, border: "none", borderRadius:2, cursor: "pointer", background: CARD, color: TEXT }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: sum.live ? "var(--live)" : MUTED, marginBottom: 4 }}>
        {sum.live > 0 ? <><LiveDot />Live now · {sum.live} match{sum.live === 1 ? "" : "es"}</> : sum.started ? "In progress" : "Up next"}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <CupLogo url={sum.logoUrl} size={32} />
        <div className="serif" style={{ fontSize: 22, color: TEXT, minWidth: 0 }}>{cup.name}</div>
      </div>
      {cup.eventType !== "live_match" && <ScoreLine sum={sum} big />}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 8, borderTop: "1px solid var(--divider)", gap: 8 }}>
        <span style={{ fontSize: 13, color: MUTED }}>{sum.status}{sum.place ? ` · ${sum.place}` : ""}</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: "var(--accent)", whiteSpace: "nowrap" }}>Open ›</span>
      </div>
    </button>
  );
}

// A cup's logo beside its name (uncropped), or the Dormie mark. Loaded lazily so
// a long cup list doesn't wait on images.
function CupLogo({ url, size }) {
  const [failed, setFailed] = useState(false);
  return (
    <span style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      {url && !failed
        ? <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)} style={{ width: size, height: size, objectFit: "contain", display: "block" }} />
        : <DormieMark size={size} />}
    </span>
  );
}
