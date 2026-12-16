import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

const CONTACT = "gebdaukas@gmail.com";

// A quiet link at the foot of a cup that opens an email already filled in with
// what we'd need to look into it: which cup, who, where in the app, which build.
export default function ReportProblem({ cupId, cupName, player, tab, matchLabel }) {
  const open = async () => {
    let build = "web";
    if (Capacitor.isNativePlatform()) {
      try { const i = await App.getInfo(); build = `iOS app ${i.version} (${i.build})`; } catch { build = "iOS app"; }
    }
    const body = [
      "What happened?",
      "",
      "",
      "What did you expect?",
      "",
      "",
      "— Please keep the details below —",
      `Cup: ${cupName || ""} (${cupId})`,
      `Signed in as: ${player || "—"}`,
      `Screen: ${tab || "—"}${matchLabel ? ` · ${matchLabel}` : ""}`,
      `App: ${build}`,
      `Device: ${navigator.userAgent}`,
      `Time: ${new Date().toString()}`,
    ].join("\n");
    const subject = `Dormie problem: ${cupName || "cup"}`;
    window.location.href = `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  return (
    <div style={{ textAlign: "center", padding: "22px 0 28px" }}>
      <button onClick={open} style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 12, textDecoration: "underline", cursor: "pointer", padding: 8 }}>
        Something not working? Report a problem
      </button>
    </div>
  );
}
