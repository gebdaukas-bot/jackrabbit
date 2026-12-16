import { useState, useRef, useEffect } from "react";
import { DormieMark } from "../components/Icon";
import { auth, googleProvider, isNative } from "../firebase";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { StatusBar, Style } from "@capacitor/status-bar";
import {
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPhoneNumber,
  RecaptchaVerifier,
} from "firebase/auth";

const GOLD = "var(--accent)";

export default function Login() {
  const [mode, setMode] = useState("google"); // "google" | "email" | "phone"
  const [isCreating, setIsCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [confirmResult, setConfirmResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const recaptchaRef = useRef(null);
  const recaptchaVerifierRef = useRef(null);

  // White status-bar text over the navy, even in the light theme; put it back on the way out.
  useEffect(() => {
    if (!isNative) return;
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    return () => {
      StatusBar.setStyle({ style: document.documentElement.dataset.theme === "light" ? Style.Light : Style.Dark }).catch(() => {});
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
    };
  }, []);

  const handleGoogle = async () => {
    setError(""); setLoading(true);
    try {
      if (isNative) {
        // Native Google sheet, then hand its token to the web SDK so the rest of the app sees the user.
        const { credential } = await FirebaseAuthentication.signInWithGoogle();
        await signInWithCredential(auth, GoogleAuthProvider.credential(credential?.idToken));
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (err) {
      if (!isCancel(err)) setError(err.message);
      setLoading(false);
    }
  };

  const handleApple = async () => {
    setError(""); setLoading(true);
    try {
      const { credential } = await FirebaseAuthentication.signInWithApple();
      const apple = new OAuthProvider("apple.com").credential({ idToken: credential?.idToken, rawNonce: credential?.nonce });
      await signInWithCredential(auth, apple);
    } catch (err) {
      if (!isCancel(err)) setError(err.message);
      setLoading(false);
    }
  };

  const isCancel = (err) =>
    ["auth/popup-cancelled-by-user", "auth/cancelled-popup-request"].includes(err.code) ||
    /cancel/i.test(err.message || "");

  const handleEmail = async () => {
    if (!email || !password) { setError("Enter email and password."); return; }
    setError(""); setLoading(true);
    try {
      if (isCreating) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      setError(friendlyError(err.code));
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (!phone) { setError("Enter a phone number."); return; }
    setError(""); setLoading(true);
    try {
      if (!recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current = new RecaptchaVerifier(auth, recaptchaRef.current, { size: "invisible" });
      }
      const result = await signInWithPhoneNumber(auth, phone, recaptchaVerifierRef.current);
      setConfirmResult(result);
    } catch (err) {
      setError(friendlyError(err.code) || err.message);
      if (recaptchaVerifierRef.current) { recaptchaVerifierRef.current.clear(); recaptchaVerifierRef.current = null; }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp) { setError("Enter the code."); return; }
    setError(""); setLoading(true);
    try {
      await confirmResult.confirm(otp);
    } catch (err) {
      setError("Invalid code. Try again.");
      setLoading(false);
    }
  };

  const friendlyError = (code) => {
    const map = {
      "auth/user-not-found": "No account with that email.",
      "auth/wrong-password": "Incorrect password.",
      "auth/invalid-email": "Invalid email address.",
      "auth/email-already-in-use": "Email already in use.",
      "auth/weak-password": "Password must be at least 6 characters.",
      "auth/invalid-phone-number": "Invalid phone number. Use format: +1 234 567 8900",
      "auth/too-many-requests": "Too many attempts. Try again later.",
      "auth/invalid-credential": "Incorrect email or password.",
    };
    return map[code] || null;
  };

  const tabStyle = (t) => ({
    flex: 1, padding: "8px 4px", background: "none",
    border: "none", borderBottom: mode === t ? `2px solid ${GOLD}` : "2px solid transparent",
    color: mode === t ? GOLD : "var(--muted)", fontSize: 12, fontWeight: 800,
    cursor: "pointer", transition: "color 0.2s",
  });

  const inputStyle = {
    width: "100%", padding: "12px 14px", background: "rgba(255,255,255,0.05)",
    border: "1px solid #ffffff22", borderRadius: 10, color: "var(--text)",
    fontSize: 14, outline: "none", boxSizing: "border-box", marginBottom: 10,
  };

  const btnStyle = (disabled) => ({
    width: "100%", padding: "14px 16px", background: disabled ? "rgba(255,255,255,0.05)" : `linear-gradient(135deg,${GOLD},color-mix(in srgb, var(--accent) 53%, transparent))`,
    border: "none", borderRadius: 12, color: disabled ? "#888" : "#000",
    fontWeight: 900, fontSize: 14, cursor: disabled ? "wait" : "pointer",
    
  });

  return (
    // Pinned to the screen edges (above the status-bar strip in index.html, which is light
    // in the light theme) and painted navy all the way out, under the clock and the home
    // indicator. It only scrolls if it has to (a small phone with the keyboard up), and
    // never rubber-bands. The board and other pages scroll as usual.
    <div style={{ position:"fixed", inset:0, zIndex:2001, display:"flex", flexDirection:"column", boxSizing:"border-box",
      padding:"max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))",
      overflowX:"hidden", overflowY:"auto", overscrollBehavior:"none", background:"var(--bg)" }}>
      <style>{`
        @keyframes titleGlow { 0%,100%{text-shadow:0 0 20px color-mix(in srgb, var(--accent) 27%, transparent),0 0 40px color-mix(in srgb, var(--accent) 13%, transparent)} 50%{text-shadow:0 0 30px color-mix(in srgb, var(--accent) 53%, transparent),0 0 60px color-mix(in srgb, var(--accent) 27%, transparent),0 0 80px color-mix(in srgb, var(--accent) 13%, transparent)} }
        @keyframes cardFloat { 0%,100%{transform:translateY(0px)} 50%{transform:translateY(-6px)} }
        .login-card { animation: cardFloat 6s ease-in-out infinite; }
        .login-title { animation: titleGlow 3s ease-in-out infinite; }
        input::placeholder { color: #3a5a4a; }
      `}</style>

      {/* Same quiet backdrop as the rest of the app: flat navy, a soft glow up top. */}
      <div style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none", background:`radial-gradient(120% 60% at 50% -10%, rgba(46,92,170,0.22) 0%, transparent 60%), radial-gradient(60% 40% at 50% 30%, color-mix(in srgb, var(--accent) 8%, transparent) 0%, transparent 70%)` }}/>

      <div style={{ position:"relative", zIndex:10, width:"100%", maxWidth:400, margin:"auto" }}>
        <div style={{ textAlign:"center", marginBottom:40 }}>
          <div style={{ marginBottom:10, display:"flex", justifyContent:"center" }}><DormieMark size={72}/></div>
          <div className="login-title" style={{ fontSize:42, fontWeight:900, color:GOLD, lineHeight:1 }}>Dormie</div>
          <div style={{ fontSize:12, color:"var(--muted)", marginTop:10 }}>Match play · live scoring</div>
        </div>

        <div className="login-card" style={{ background:"rgba(8,18,36,0.75)", backdropFilter:"blur(20px)", WebkitBackdropFilter:"blur(20px)", border:`1px solid color-mix(in srgb, var(--accent) 20%, transparent)`, borderRadius:12, padding:"28px 28px 24px", boxShadow:`0 8px 40px rgba(0,0,0,0.6),0 0 0 1px color-mix(in srgb, var(--accent) 7%, transparent) inset` }}>

          {/* Tabs */}
          <div style={{ display:"flex", borderBottom:"1px solid #ffffff11", marginBottom:20 }}>
            <button style={tabStyle("google")} onClick={()=>{setMode("google");setError("");}}>{isNative ? "Quick" : "Google"}</button>
            <button style={tabStyle("email")} onClick={()=>{setMode("email");setError("");}}>Email</button>
            {/* Phone sign-in needs a web reCAPTCHA, which doesn't run inside the iOS app. */}
            {!isNative && <button style={tabStyle("phone")} onClick={()=>{setMode("phone");setError("");setConfirmResult(null);}}>Phone</button>}
          </div>

          {error && (
            <div style={{ fontSize:12, color:"var(--danger)", marginBottom:14, padding:"8px 10px", background:"color-mix(in srgb, var(--danger) 9%, transparent)", borderRadius:10, wordBreak:"break-all", border:"1px solid color-mix(in srgb, var(--danger) 20%, transparent)" }}>
              {error}
            </div>
          )}

          {/* Google */}
          {mode === "google" && (
            <button onClick={handleGoogle} disabled={loading} style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:12, padding:"14px 16px", background:loading?"rgba(255,255,255,0.05)":"rgba(255,255,255,0.08)", border:`1px solid ${loading?"#ffffff22":"#ffffff33"}`, borderRadius:12, cursor:loading?"wait":"pointer", fontSize:14, fontWeight:600, color:"var(--text)", opacity:loading?0.7:1, transition:"background 0.2s", boxShadow:loading?"none":"0 2px 12px rgba(0,0,0,0.3)" }}>
              {loading ? (
                <div style={{ width:20, height:20, border:"2px solid #ffffff33", borderTop:`2px solid ${GOLD}`, borderRadius:"50%", animation:"cardFloat 0.8s linear infinite" }}/>
              ) : (
                <svg width="20" height="20" viewBox="0 0 48 48">
                  <path fill="#4285F4" d="M44.5 20H24v8.5h11.8C34.7 33.9 29.9 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 5.1 29.6 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21c10.5 0 20-7.5 20-21 0-1.4-.1-2.7-.3-4H44.5v.5z"/>
                  <path fill="#34A853" d="M6.3 14.7l7 5.1C15.1 16.5 19.2 14 24 14c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 5.1 29.6 3 24 3c-7.6 0-14.2 4.6-17.7 11.7z"/>
                  <path fill="#FBBC05" d="M24 45c5.8 0 10.7-1.9 14.3-5.2l-6.6-5.4C29.9 36 27.1 37 24 37c-5.8 0-10.7-3.9-12.5-9.2l-7 5.4C8 39.7 15.4 45 24 45z"/>
                  <path fill="#EA4335" d="M44.5 20H24v8.5h11.8c-.6 2.9-2.1 5.3-4.3 7l6.6 5.4C41.7 37.5 45 31.2 45 24c0-1.4-.1-2.7-.3-4z"/>
                </svg>
              )}
              {loading ? "Signing in..." : "Continue with Google"}
            </button>
          )}

          {/* Apple requires Sign in with Apple alongside Google in iOS apps. */}
          {mode === "google" && isNative && (
            <button onClick={handleApple} disabled={loading} style={{ width:"100%", marginTop:12, display:"flex", alignItems:"center", justifyContent:"center", gap:10, padding:"14px 16px", background:"#fff", border:"none", borderRadius:12, cursor:loading?"wait":"pointer", fontSize:14, fontWeight:600, color:"#000", opacity:loading?0.7:1 }}>
              <svg width="18" height="18" viewBox="0 0 384 512" fill="#000"><path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>
              Sign in with Apple
            </button>
          )}

          {/* Email */}
          {mode === "email" && (
            <div>
              <input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} style={inputStyle}
                onKeyDown={e=>e.key==="Enter"&&handleEmail()}/>
              <input type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} style={inputStyle}
                onKeyDown={e=>e.key==="Enter"&&handleEmail()}/>
              <button onClick={handleEmail} disabled={loading} style={btnStyle(loading)}>
                {loading ? "..." : isCreating ? "Create account" : "Sign in"}
              </button>
              <button onClick={()=>{setIsCreating(c=>!c);setError("");}} style={{ width:"100%", marginTop:10, background:"none", border:"none", color:"var(--muted)", fontSize:12, cursor:"pointer" }}>
                {isCreating ? "Already have an account? Sign in" : "No account? Create one"}
              </button>
            </div>
          )}

          {/* Phone */}
          {mode === "phone" && (
            <div>
              {!confirmResult ? (
                <>
                  <input type="tel" placeholder="+1 234 567 8900" value={phone} onChange={e=>setPhone(e.target.value)} style={inputStyle}
                    onKeyDown={e=>e.key==="Enter"&&handleSendOtp()}/>
                  <div style={{ fontSize:12, color:"var(--muted)", marginBottom:12 }}>Include country code (e.g. +1 for US)</div>
                  <button onClick={handleSendOtp} disabled={loading} style={btnStyle(loading)}>
                    {loading ? "Sending..." : "Send code"}
                  </button>
                  <div ref={recaptchaRef}/>
                </>
              ) : (
                <>
                  <div style={{ fontSize:12, color:"var(--muted)", marginBottom:12, textAlign:"center" }}>Code sent to {phone}</div>
                  <input type="number" inputMode="numeric" placeholder="6-digit code" value={otp} onChange={e=>setOtp(e.target.value)} style={inputStyle}
                    onKeyDown={e=>e.key==="Enter"&&handleVerifyOtp()}/>
                  <button onClick={handleVerifyOtp} disabled={loading} style={btnStyle(loading)}>
                    {loading ? "Verifying..." : "Verify code"}
                  </button>
                  <button onClick={()=>{setConfirmResult(null);setOtp("");setError("");}} style={{ width:"100%", marginTop:10, background:"none", border:"none", color:"var(--muted)", fontSize:12, cursor:"pointer" }}>
                    ← Change number
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div style={{ textAlign:"center", marginTop:20, fontSize:12, color:"#3a5a4a" }}>
          NO ACCOUNT NEEDED · JUST SIGN IN
        </div>
      </div>
    </div>
  );
}
