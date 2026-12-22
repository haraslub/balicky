import { fold } from "./parser-utils.js";
function pragueParts(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Prague",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .filter((x) => x.type !== "literal")
      .map((x) => [x.type, Number(x.value)]),
  );
}
export function pragueTime(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const p = pragueParts(new Date(guess));
    guess += wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  const p = pragueParts(new Date(guess));
  if (
    p.year !== year ||
    p.month !== month ||
    p.day !== day ||
    p.hour !== hour ||
    p.minute !== minute
  )
    return null;
  return new Date(guess).toISOString();
}

export function extractDeadline(text, receivedAt) {
  const months = [
    "ledna",
    "unora",
    "brezna",
    "dubna",
    "kvetna",
    "cervna",
    "cervence",
    "srpna",
    "zari",
    "rijna",
    "listopadu",
    "prosince",
  ];
  const folded = fold(text).replace(
      /(\d{1,2})\.\s*(ledna|unora|brezna|dubna|kvetna|cervna|cervence|srpna|zari|rijna|listopadu|prosince)\b/g,
      (_, day, month) => `${day}. ${months.indexOf(month) + 1}.`,
    ),
    received = pragueParts(new Date(receivedAt));
  // Only dates explicitly attached to a pickup/posting deadline. Never infer holding periods.
  const pattern =
    /(?:vyzved\w*|vyzved\w* si|odesl\w*|poslete|podejte|zastavte|ulozen\w*:?|ulozni doba|nejpozdeji|pick.?up|collect|ship|send)[^\n.!?]{0,65}?(?:\bdo\b|\bby\b|until|konci|nejpozdeji)\s*:?\s*(?:dne\s+)?(?:(?:pondeli|utery|stredy?|ctvrtka?|patku|soboty?|nedele)\s*)?(\d{1,2}\.\s*\d{1,2}\.(?:\s*\d{4})?|\d{4}-\d{2}-\d{2}|dnes|zitra)(?:[, ]*\s*(?:v|do|at)?\s*(\d{1,2}):(\d{2}))?/g;
  const dates = [];
  let deadlineDay;
  for (const match of folded.matchAll(pattern)) {
    let y = received.year,
      m = received.month,
      d = received.day;
    const value = match[1];
    if (value === "zitra") {
      const next = new Date(Date.UTC(y, m - 1, d + 1));
      y = next.getUTCFullYear();
      m = next.getUTCMonth() + 1;
      d = next.getUTCDate();
    } else if (value.includes("-")) [y, m, d] = value.split("-").map(Number);
    else if (value !== "dnes") {
      const parts = value.split(".").map((s) => Number(s.trim()));
      [d, m] = parts;
      y = parts[2] || y;
      if (!parts[2] && m === 1 && received.month === 12) y++;
      if (!parts[2] && m === 12 && received.month === 1) y--;
    }
    const exact = !!match[2];
    // A date without a time stays explicitly date-only; 09:00 is a reminder planning time, not an expiry claim.
    const at = pragueTime(
      y,
      m,
      d,
      exact ? Number(match[2]) : 9,
      exact ? Number(match[3]) : 0,
    );
    if (at) {
      const day = Date.UTC(y, m - 1, d);
      if (deadlineDay !== undefined && deadlineDay !== day) return null;
      deadlineDay = day;
      dates.push({
        at,
        precision: exact ? "time" : "date",
        evidence: match[0],
      });
    }
  }
  // An exact time refines a date-only summary for the same Prague day.
  const times = dates.filter((date) => date.precision === "time");
  if (new Set(times.map((date) => date.at)).size > 1) return null;
  return times[0] ?? dates[0] ?? null;
}

// Forwarded Seznam messages retain the original envelope in the body.
