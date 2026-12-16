import { useEffect, useState } from "react";
import { DormieMark } from "../components/Icon";
import { useParams, useNavigate } from "react-router-dom";
import { joinCup } from "../utils/joinCup";
import { useTheme } from "../context/ThemeContext";
import { GOLD } from "../utils/scoring";
import LiveBackground from "../components/LiveBackground";
import Login from "./Login";
import { isNative } from "../firebase";
import { copyText } from "../components/CopyField";

const APP_STORE = "https://apps.apple.com/app/id6828221822";
// iPhone or iPad Safari (iPadOS reports itself as a Mac with touch).
const onIOSWeb = () => !isNative && typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export default function JoinPage({ user }) {
  const { code } = useParams();
  const nav = useNavigate();
  const { MUTED, BORDER } = useTheme();
  const [status, setStatus] = useState("joining");
  const [error, setError] = useState("");
  const [inBrowser, setInBrowser] = useState(false);

  useEffect(() => {
    if (!user || !code) return;
    const join = async () => {
      try {
        nav(`/cup/${await joinCup(user, code)}`, { replace: true });
      } catch (e) {
        setError(e.message || "Something went wrong. Try again.");
        setStatus("error");
      }
    };
    join();
  }, [user, code, nav]);

  // Not logged in — show login page; after sign-in, AuthGate re-renders and this component gets user
  // On an iPhone without the app (with it, the link opens the app instead):
  // point them at the App Store first, with the code to join once it's installed.
  if (!user && onIOSWeb() && !inBrowser) return <GetTheApp code={code} onBrowser={() => setInBrowser(true)} />;
  if (!user) return <Login />;

  return (
    <div style={{ minHeight: "var(--page-h)", boxSizing: "border-box", display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
      <LiveBackground/>
      <div style={{ background:"var(--glass-85)", backdropFilter:"blur(12px)", border:`1px solid ${BORDER}`, borderRadius:20, padding:"32px 28px", width:"100%", maxWidth:340, textAlign:"center" }}>
        {status === "joining" && (
          <>
            <div style={{ marginBottom:12, display:"flex", justifyContent:"center" }}><DormieMark size={48}/></div>
            <div style={{ fontSize:16, fontWeight:800, color:"var(--gold-text)", fontFamily:"var(--mono)", letterSpacing:1, marginBottom:8 }}>DORMIE</div>
            <div style={{ fontSize:14, color:MUTED }}>Joining cup…</div>
          </>
        )}
        {status === "error" && (
          <>
            <div style={{ fontSize:32, marginBottom:12 }}>⚠️</div>
            <div style={{ fontSize:14, color:"#e74c3c", marginBottom:20 }}>{error}</div>
            <button onClick={()=>nav("/")} style={{ padding:"10px 24px", background:GOLD, border:"none", borderRadius:10, color:"#000", fontWeight:800, fontSize:14, cursor:"pointer" }}>
              Go Home
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function GetTheApp({ code, onBrowser }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2001, display: "flex", flexDirection: "column", boxSizing: "border-box",
      padding: "max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))",
      overflowY: "auto", background: "#060e1c", backgroundImage: "radial-gradient(120% 60% at 50% -10%, rgba(46,92,170,0.22) 0%, transparent 60%)" }}>
      <div style={{ width: "100%", maxWidth: 400, margin: "auto", textAlign: "center", color: "#fff" }}>
        <div style={{ display: "flex", justifyContent: "center" }}><DormieMark size={64} /></div>
        <div style={{ fontSize: 24, fontWeight: 900, marginTop: 18, lineHeight: 1.2 }}>You're invited to a cup</div>
        <div style={{ fontSize: 16, color: "#95a1bb", marginTop: 8, lineHeight: 1.45 }}>
          Get Dormie for live scores, your matches and notifications when points go up.
        </div>
        <a href={APP_STORE}
          style={{ display: "block", marginTop: 26, padding: 16, background: `linear-gradient(135deg,${GOLD},${GOLD}cc)`, borderRadius: 14, color: "#000", fontWeight: 900, fontSize: 14, fontFamily: "var(--mono)", letterSpacing: 1, textDecoration: "none" }}>
          GET THE APP
        </a>
        {code && (
          <div style={{ marginTop: 22, textAlign: "left" }}>
            <div style={{ fontSize: 14, color: "#c4ccdb", marginBottom: 8, lineHeight: 1.45 }}>
              Then sign in, tap <b>Join a cup</b> and enter this code (or tap the invite link again):
            </div>
            <button onClick={async () => { if (await copyText(code)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "rgba(255,255,255,0.07)", border: `1px solid ${copied ? GOLD : "rgba(255,255,255,0.12)"}`, borderRadius: 12, cursor: "pointer" }}>
              <span style={{ fontFamily: "var(--mono)", fontSize: 24, fontWeight: 900, letterSpacing: 4, color: GOLD }}>{code}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: copied ? GOLD : "#c4ccdb" }}>{copied ? "Copied ✓" : "Copy code"}</span>
            </button>
          </div>
        )}
        <button onClick={onBrowser}
          style={{ width: "100%", marginTop: 14, padding: 14, background: "none", border: "none", color: "#95a1bb", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          Continue in the browser
        </button>
      </div>
    </div>
  );
}
