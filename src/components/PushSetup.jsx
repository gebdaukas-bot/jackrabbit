import { useEffect, useState } from "react";
import { StatusBar, Style } from "@capacitor/status-bar";
import { DormieMark } from "./Icon";
import { enablePushEverywhere, declinePushEverywhere } from "../utils/push";

// Example notifications, so it's clear what saying yes gets you.
const SAMPLES = [
  { title: "Team Blue secured a point", body: "Henry & Geb beat Spencer & Hunter 4&3" },
  { title: "End of Day 1", body: "Blue 4.5 · Red 3.5" },
  { title: "🎯 Closest to the pin on 6", body: "Cy Cole takes the lead at 6′ 1″" },
];

// Shown once after signing in in the iOS app, while iOS would still show its
// permission prompt: yes signs this phone up for all the member's cups.
export default function PushSetup({ uid, onDone }) {
  const [busy, setBusy] = useState(false);

  // Status-bar text follows the theme (the page is the theme background).
  useEffect(() => {
    StatusBar.setStyle({ style: document.documentElement.dataset.theme === "light" ? Style.Light : Style.Dark }).catch(() => {});
    return () => {
      StatusBar.setStyle({ style: document.documentElement.dataset.theme === "light" ? Style.Light : Style.Dark }).catch(() => {});
    };
  }, []);

  const turnOn = async () => {
    setBusy(true);
    try { await enablePushEverywhere(uid); } catch {}
    onDone();
  };
  const notNow = () => { declinePushEverywhere(); onDone(); };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2001, display: "flex", flexDirection: "column", boxSizing: "border-box",
      padding: "max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))",
      overflowX: "hidden", overflowY: "auto", overscrollBehavior: "none", background: "var(--bg)",
      animation: "fadeIn .25s ease-out" }}>
      <div style={{ width: "100%", maxWidth: 400, margin: "auto", textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center" }}><DormieMark size={56} /></div>
        <div style={{ fontSize: 24, fontWeight:800, color: "#fff", marginTop: 18, lineHeight: 1.2 }}>Don't miss a point</div>
        <div style={{ fontSize: 16, color: "var(--muted)", marginTop: 8, lineHeight: 1.45 }}>
          Get a notification the moment something happens in your cups, even when you're on another hole.
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "26px 0 28px", textAlign: "left" }}>
          {SAMPLES.map(n => (
            <div key={n.title} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <DormieMark size={30} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.title}</div>
                <div style={{ fontSize: 14, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.body}</div>
              </div>
            </div>
          ))}
        </div>

        <button onClick={turnOn} disabled={busy}
          style={{ width: "100%", padding: 16, background: "var(--accent)", border: "none", borderRadius: 12, color:"var(--on-accent)", fontWeight:800, fontSize: 14, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.7 : 1 }}>
          {busy ? "…" : "Turn on notifications"}
        </button>
        <button onClick={notNow} disabled={busy}
          style={{ width: "100%", marginTop: 8, padding: 14, background: "none", border: "none", color: "var(--muted)", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          Not now
        </button>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>You can change this for each cup with the 🔔 at the top.</div>
      </div>
    </div>
  );
}
