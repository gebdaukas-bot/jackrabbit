// A gross score drawn in its golf shape, compared to par (Blend): eagle or better
// a double circle and birdie a circle (#A2CEB3), par plain, bogey a square and
// double bogey or worse a double square (#E79A84). The number itself stays the
// text color. One component for score entry (42px), hole by hole and the
// scorecards (scaled down). `gross` null shows a dot, or nothing when `blank`.
export default function ScoreShape({ gross, par = 4, size = 42, fontSize, weight = 600, blank = false, plain = false }) {
  const fs = fontSize || Math.round(size * 0.52);
  const box = { width: size, height: size, boxSizing: "border-box", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, position: "relative", fontSize: fs, fontWeight: weight, color: "var(--text)", lineHeight: 1 };
  if (gross === null || gross === undefined || gross === "") return <span style={{ ...box, color: "var(--muted)" }}>{blank ? "" : "·"}</span>;
  const d = plain ? 0 : gross - par;
  const line = Math.max(1, Math.round(size / 28)); // 1.5px at 42, 1px small
  const ring = d < 0 ? "var(--birdie)" : "var(--bogey)";
  const round = d < 0 ? "50%" : 1;
  const double = d <= -2 || d >= 2;
  const gap = Math.max(2, Math.round(size * 0.1));
  return (
    <span aria-label={`${gross}${d <= -2 ? ", eagle or better" : d === -1 ? ", birdie" : d === 1 ? ", bogey" : d >= 2 ? ", double bogey or worse" : ""}`}
      style={{ ...box, ...(d !== 0 ? { border: `${size >= 30 ? 1.5 : line}px solid ${ring}`, borderRadius: round } : {}) }}>
      {double && <span aria-hidden style={{ position: "absolute", inset: gap, border: `${size >= 30 ? 1.5 : line}px solid ${ring}`, borderRadius: round }} />}
      <span style={{ position: "relative" }}>{gross}</span>
    </span>
  );
}
