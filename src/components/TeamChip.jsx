import { teamMark, teamOutline } from "../utils/color";

// A small swatch of a team's color, shown beside its name so teams aren't told
// apart by text color alone. Deep shades are lightened to stand out at this size
// (teamMark); black keeps its outline.
export default function TeamChip({ color, size = 8, style, surface = "card" }) {
  return <span aria-hidden style={{ display: "inline-block", width: size, height: size, borderRadius: 2, background: teamMark(color, surface), boxShadow: teamOutline(color), verticalAlign: "middle", flexShrink: 0, ...style }} />;
}
