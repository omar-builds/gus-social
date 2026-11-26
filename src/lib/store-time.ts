// The store runs on Eastern time; the manager picks dates and times in store time.
export const STORE_TZ = "America/New_York";

// "2026-12-04" + "11:00" in store time -> UTC ISO string (handles daylight saving).
export function storeTimeToUtc(date: string, time: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: STORE_TZ, timeZoneName: "shortOffset" })
    .formatToParts(guess).find((p) => p.type === "timeZoneName")?.value ?? "GMT-5";
  const m = offset.match(/GMT([+-]\d+)(?::(\d+))?/);
  const minutes = m ? Number(m[1]) * 60 + Math.sign(Number(m[1])) * Number(m[2] ?? 0) : -300;
  return new Date(guess.getTime() - minutes * 60_000).toISOString();
}

// Database timestamps are stored in UTC without a zone marker; treat bare values as UTC.
export function formatStoreTime(iso: string): string {
  const utc = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`;
  return new Intl.DateTimeFormat("en-US", { timeZone: STORE_TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .format(new Date(utc));
}

export function todayInStore(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TZ }).format(new Date());
}

export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
