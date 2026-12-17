// Injectable clock and UTC day arithmetic (Agent 4).
//
// Scheduling uses whole UTC days since the Unix epoch. The result therefore does not depend on
// the machine's time zone, daylight-saving changes or restarts: the same stored state and the
// same instant always produce the same schedule.

import { invalid } from './errors.ts';

export interface Clock { now(): Date }

export const systemClock: Clock = { now: () => new Date() };

/** A clock that returns a fixed instant (tests). `advance` moves it forward. */
export function fixedClock(iso: string): Clock & { advanceDays(days: number): void; set(iso: string): void } {
  let t = parseInstant(iso, 'clock');
  return {
    now: () => new Date(t),
    advanceDays(days: number) { t += days * DAY_MS; },
    set(next: string) { t = parseInstant(next, 'clock'); },
  };
}

export const DAY_MS = 86_400_000;

/** Whole UTC days since 1970-01-01 for an instant. */
export function utcDay(date: Date): number {
  const t = date.getTime();
  if (!Number.isFinite(t)) throw invalid('date');
  return Math.floor(t / DAY_MS);
}

export function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

/** Parses a strict ISO 8601 instant with an explicit offset; returns epoch milliseconds. */
export function parseInstant(value: unknown, field: string): number {
  if (typeof value !== 'string' || !ISO_RE.test(value)) throw invalid(field);
  const t = Date.parse(value);
  if (!Number.isFinite(t)) throw invalid(field);
  return t;
}

/** Canonical UTC ISO form of an instant. */
export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

/** Strict 'YYYY-MM-DD' (UTC calendar date) → UTC day number. Rejects impossible dates. */
export function dateToDay(value: unknown, field: string): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid(field);
  const t = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== value) throw invalid(field);
  return Math.floor(t / DAY_MS);
}
