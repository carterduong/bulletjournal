/**
 * Journal notes live in localStorage. This module copies them into a JSON file
 * and back, so the same journal can move to another browser.
 *
 * Keys match the ones PlanArea writes: "M.D.YYYY", "weekend-N", "this-week-N",
 * "this-month-N", and "next-month-N".
 */

export const JOURNAL_APP_ID = "bulletjournal";
export const JOURNAL_EXPORT_VERSION = 1;

const DAILY_KEY = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const WEEK_KEY = /^(weekend|this-week)-(\d{1,2})$/;
const MONTH_KEY = /^(this-month|next-month)-(\d{1,2})$/;

export type JournalEntries = Record<string, string>;

export type JournalExport = {
  app: typeof JOURNAL_APP_ID;
  version: typeof JOURNAL_EXPORT_VERSION;
  exportedAt: string;
  entries: JournalEntries;
};

export type StorageLike = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type ParseResult =
  | { ok: true; document: JournalExport }
  | { ok: false; error: string };

export type JournalComparison = {
  incoming: number;
  current: number;
  overlap: number;
  onlyHere: number;
};

export type ImportMode = "merge" | "replace";

export type ImportResult = {
  written: number;
  removed: number;
};

export function isJournalKey(key: string): boolean {
  const daily = DAILY_KEY.exec(key);
  if (daily) {
    const month = Number(daily[1]);
    const day = Number(daily[2]);
    const year = Number(daily[3]);
    if (daily[1] !== String(month) || daily[2] !== String(day)) return false;
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(year, month - 1, day);
    return (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    );
  }

  const week = WEEK_KEY.exec(key);
  if (week) {
    const value = Number(week[2]);
    return week[2] === String(value) && value >= 1 && value <= 53;
  }

  const month = MONTH_KEY.exec(key);
  if (month) {
    const value = Number(month[2]);
    return month[2] === String(value) && value >= 1 && value <= 12;
  }

  return false;
}

function journalKeyOrder(key: string): [number, number, number, number] {
  const daily = DAILY_KEY.exec(key);
  if (daily) {
    return [0, Number(daily[3]), Number(daily[1]), Number(daily[2])];
  }

  const week = WEEK_KEY.exec(key);
  if (week) {
    const group = week[1] === "weekend" ? 1 : 2;
    return [group, Number(week[2]), 0, 0];
  }

  const month = MONTH_KEY.exec(key);
  if (month) {
    const group = month[1] === "this-month" ? 3 : 4;
    return [group, Number(month[2]), 0, 0];
  }

  return [9, 0, 0, 0];
}

export function sortJournalKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const left = journalKeyOrder(a);
    const right = journalKeyOrder(b);
    for (let index = 0; index < left.length; index++) {
      const difference = left[index]! - right[index]!;
      if (difference !== 0) return difference;
    }
    return a.localeCompare(b);
  });
}

export function readJournalKeys(storage: StorageLike): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key && isJournalKey(key)) keys.push(key);
  }
  return keys;
}

export function readJournalEntries(storage: StorageLike): JournalEntries {
  const entries: JournalEntries = {};
  for (const key of readJournalKeys(storage)) {
    const value = storage.getItem(key);
    if (value) entries[key] = value;
  }
  return entries;
}

export function createJournalExport(
  entries: JournalEntries,
  exportedAt: Date = new Date(),
): JournalExport {
  const sorted: JournalEntries = {};
  for (const key of sortJournalKeys(Object.keys(entries))) {
    const value = entries[key];
    if (!isJournalKey(key) || !value) continue;
    sorted[key] = value;
  }

  return {
    app: JOURNAL_APP_ID,
    version: JOURNAL_EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    entries: sorted,
  };
}

export function serializeJournalExport(document: JournalExport): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function journalExportFilename(exportedAt: Date): string {
  const year = exportedAt.getFullYear();
  const month = String(exportedAt.getMonth() + 1).padStart(2, "0");
  const day = String(exportedAt.getDate()).padStart(2, "0");
  return `bulletjournal-${year}-${month}-${day}.json`;
}

function failure(error: string): ParseResult {
  return { ok: false, error };
}

function trimKey(key: string): string {
  return key.length > 40 ? `${key.slice(0, 40)}…` : key;
}

export function parseJournalExport(raw: string): ParseResult {
  const source = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return failure("That file is not valid JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return failure("That file is not a bullet journal export.");
  }

  const record = parsed as Record<string, unknown>;
  if (record.app !== JOURNAL_APP_ID) {
    return failure("That file is not a bullet journal export.");
  }

  if (record.version !== JOURNAL_EXPORT_VERSION) {
    if (typeof record.version === "number" && record.version > JOURNAL_EXPORT_VERSION) {
      return failure("That file is from a newer version of the journal.");
    }
    return failure("That file is not a bullet journal export.");
  }

  if (
    !record.entries ||
    typeof record.entries !== "object" ||
    Array.isArray(record.entries)
  ) {
    return failure("That file does not contain notes.");
  }

  const entries: JournalEntries = {};
  for (const [key, value] of Object.entries(record.entries)) {
    const label = trimKey(key);
    if (!isJournalKey(key)) {
      return failure(`The file has a note this journal can't store (${label}).`);
    }
    if (typeof value !== "string") {
      return failure(`A note in the file is not text (${label}).`);
    }
    if (value === "") {
      return failure(`The file has an empty note (${label}).`);
    }
    entries[key] = value;
  }

  return {
    ok: true,
    document: {
      app: JOURNAL_APP_ID,
      version: JOURNAL_EXPORT_VERSION,
      exportedAt: typeof record.exportedAt === "string" ? record.exportedAt : "",
      entries,
    },
  };
}

export function dailyKeyBounds(
  entries: JournalEntries,
): { earliest: string; latest: string } | null {
  const daily = sortJournalKeys(Object.keys(entries)).filter((key) =>
    DAILY_KEY.test(key),
  );
  const earliest = daily[0];
  const latest = daily[daily.length - 1];
  if (!earliest || !latest) return null;
  return { earliest, latest };
}

function formatDailyKey(key: string): string {
  const [month, day, year] = key.split(".").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year!, month! - 1, day));
}

function notesLabel(count: number): string {
  return `${count} ${count === 1 ? "note" : "notes"}`;
}

export function describeJournalEntries(entries: JournalEntries): string {
  const keys = Object.keys(entries);
  const label = notesLabel(keys.length);
  const bounds = dailyKeyBounds(entries);
  if (!bounds) return `${label}.`;

  const dailyCount = keys.filter((key) => DAILY_KEY.test(key)).length;
  const earliest = formatDailyKey(bounds.earliest);
  const latest = formatDailyKey(bounds.latest);
  const sameDay = bounds.earliest === bounds.latest;

  if (dailyCount === keys.length) {
    return sameDay ? `${label} on ${earliest}.` : `${label}, from ${earliest} to ${latest}.`;
  }

  const span = sameDay ? earliest : `${earliest} to ${latest}`;
  const dailyPhrase =
    dailyCount === 1 ? `a daily note from ${span}` : `daily notes from ${span}`;
  return `${label}, including ${dailyPhrase}.`;
}

export function compareJournals(
  current: JournalEntries,
  incoming: JournalEntries,
): JournalComparison {
  let overlap = 0;
  for (const key of Object.keys(incoming)) {
    if (Object.hasOwn(current, key)) overlap++;
  }

  const currentCount = Object.keys(current).length;
  return {
    incoming: Object.keys(incoming).length,
    current: currentCount,
    overlap,
    onlyHere: currentCount - overlap,
  };
}

export function applyJournalImport(
  storage: StorageLike,
  entries: JournalEntries,
  mode: ImportMode,
): ImportResult {
  for (const [key, value] of Object.entries(entries)) {
    if (!isJournalKey(key) || typeof value !== "string" || value === "") {
      throw new Error(`Refusing to import an unrecognized note (${key})`);
    }
  }

  const existingNotes = readJournalEntries(storage);

  for (const [key, value] of Object.entries(entries)) {
    storage.setItem(key, value);
  }

  // Delete leftovers only after every write succeeds, so running out of space
  // cannot erase notes that were not in the file.
  let removed = 0;
  if (mode === "replace") {
    for (const key of readJournalKeys(storage)) {
      if (Object.hasOwn(entries, key)) continue;
      if (Object.hasOwn(existingNotes, key)) removed++;
      storage.removeItem(key);
    }
  }

  return { written: Object.keys(entries).length, removed };
}
