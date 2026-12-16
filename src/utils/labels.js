// One name for the format: "Best Ball", never "Fourballs". Older cups stored
// "Fourballs" in day names and as a round format; read them the new way.
const FOURBALL = /\bfour[\s-]?balls?\b/gi;

export function bestBallWording(day) {
  if (!day) return day;
  const rounds = day.rounds && (Array.isArray(day.rounds) ? day.rounds : Object.values(day.rounds));
  return {
    ...day,
    ...(day.label ? { label: day.label.replace(FOURBALL, "Best Ball") } : {}),
    ...(day.format && FOURBALL.test(day.format) ? { format: "2v2 Best Ball" } : {}),
    ...(rounds ? { rounds: rounds.map(r => (r?.format && new RegExp(FOURBALL.source, "i").test(r.format) ? { ...r, format: "2v2 Best Ball" } : r)) } : {}),
  };
}
