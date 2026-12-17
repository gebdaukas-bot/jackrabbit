// Simple line icons drawn in the current text color, so they follow the theme
// and the active/inactive tab color (emoji render differently on every phone).
const PATHS = {
  board: <><path d="M5 20V11" /><path d="M12 20V4" /><path d="M19 20v-7" /></>,
  flag: <><path d="M6 21V4" /><path d="M6 4h11l-2.5 4L17 12H6" /></>,
  sliders: <><path d="M4 7h9" /><path d="M17 7h3" /><circle cx="15" cy="7" r="2" /><path d="M4 17h3" /><path d="M11 17h9" /><circle cx="9" cy="17" r="2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>,
  // Longest drive: a ball's flight, rising off the tee.
  drive: <><path d="M3 19c4-9 10-13 17-14" /><path d="M15 4.5l5 .5-1.5 4.5" /><circle cx="4" cy="20" r="1" /></>,
  // Closest to the pin: the flag on the green.
  pin: <><path d="M7 21V3" /><path d="M7 4h10l-3 3.5L17 11H7" /><path d="M3 21h10" /></>,
  ruler: <><rect x="3" y="8" width="18" height="8" rx="1" /><path d="M7 8v3M11 8v4M15 8v3M19 8v2" /></>,
  card: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="M8 8.5h8" /><path d="M8 12.5h8" /><path d="M8 16.5h5" /></>,
};

export default function Icon({ name, size = 16, strokeWidth = 2, style }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }}>
      {PATHS[name]}
    </svg>
  );
}

// The Dormie mark: a golf ball asleep on its tee (dormie, dormir), on a deep
// green badge (Blend). The iOS app icon keeps its own art (assets/icon.svg).
export function DormieMark({ size = 22 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 240 240" style={{ flexShrink: 0 }}>
      <rect width="240" height="240" rx="8" fill="#2C7A58" />
      <path d="M96 178h48l-8 22h-32z" fill="#A2CEB3" />
      <rect x="114" y="170" width="12" height="12" fill="#A2CEB3" />
      <circle cx="120" cy="118" r="62" fill="#F4F5F0" />
      <path d="M92 120q10 10 20 0M130 120q10 10 20 0" stroke="#132821" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M122 138q6 5 12 0" stroke="#132821" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g fill="#A2CEB3" fontFamily="Georgia, serif" fontWeight="700">
        <text x="172" y="62" fontSize="30">z</text>
        <text x="192" y="40" fontSize="22">z</text>
      </g>
    </svg>
  );
}
