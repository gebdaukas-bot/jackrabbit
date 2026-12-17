// The page backdrop behind every screen: the flat Fairway background, so scores
// and team colors carry the page.
export default function LiveBackground() {
  return <div aria-hidden style={{ position: "fixed", inset: 0, zIndex: -1, pointerEvents: "none", background: "var(--bg)" }} />;
}
