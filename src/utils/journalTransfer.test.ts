import { describe, expect, it } from "vitest";
import { formatDate } from "./dateUtils";
import {
  applyJournalImport,
  compareJournals,
  createJournalExport,
  dailyKeyBounds,
  describeJournalEntries,
  isJournalKey,
  journalExportFilename,
  parseJournalExport,
  readJournalEntries,
  serializeJournalExport,
  sortJournalKeys,
  type StorageLike,
} from "./journalTransfer";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function exportRaw(
  entries: Record<string, unknown>,
  extras: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    app: "bulletjournal",
    version: 1,
    exportedAt: "2026-12-16T00:00:00.000Z",
    entries,
    ...extras,
  });
}

describe("isJournalKey", () => {
  it("accepts the keys the journal writes", () => {
    expect(isJournalKey(formatDate(new Date(2026, 11, 16), true))).toBe(true);
    expect(isJournalKey(formatDate(new Date(2024, 1, 29), true))).toBe(true);
    expect(isJournalKey("weekend-1")).toBe(true);
    expect(isJournalKey("weekend-53")).toBe(true);
    expect(isJournalKey("this-week-12")).toBe(true);
    expect(isJournalKey("this-month-1")).toBe(true);
    expect(isJournalKey("next-month-12")).toBe(true);
  });

  it("rejects keys the journal would never load", () => {
    expect(isJournalKey("weekend-0")).toBe(false);
    expect(isJournalKey("weekend-54")).toBe(false);
    expect(isJournalKey("weekend-01")).toBe(false);
    expect(isJournalKey("this-week-00")).toBe(false);
    expect(isJournalKey("this-month-0")).toBe(false);
    expect(isJournalKey("this-month-13")).toBe(false);
    expect(isJournalKey("next-month-13")).toBe(false);
    expect(isJournalKey("02.1.2026")).toBe(false);
    expect(isJournalKey("2.01.2026")).toBe(false);
    expect(isJournalKey("2.31.2026")).toBe(false);
    expect(isJournalKey("2.29.2026")).toBe(false);
    expect(isJournalKey("13.1.2026")).toBe(false);
    expect(isJournalKey("1.1.26")).toBe(false);
    expect(isJournalKey("theme")).toBe(false);
    expect(isJournalKey("")).toBe(false);
    expect(isJournalKey("__proto__")).toBe(false);
  });
});

describe("readJournalEntries", () => {
  it("keeps journal notes and ignores everything else", () => {
    const storage = createMemoryStorage({
      "12.16.2026": "buy milk",
      "12.17.2026": "",
      "weekend-51": "   ",
      theme: "dark",
    });

    expect(readJournalEntries(storage)).toEqual({
      "12.16.2026": "buy milk",
      "weekend-51": "   ",
    });
  });
});

describe("journal export", () => {
  it("sorts notes and round-trips through JSON", () => {
    const exportedAt = new Date(2026, 11, 16, 15, 4, 0);
    const document = createJournalExport(
      {
        "next-month-1": "later",
        "this-week-10": "week ten",
        "1.1.2026": "new year",
        "weekend-1": "rest",
        "this-month-12": "december",
        "12.31.2025": "eve",
        "2.29.2024": "leap",
        "this-week-1": "week one",
        "weekend-10": "later weekend",
        nope: "skip",
        "1.2.2026": "",
      },
      exportedAt,
    );

    expect(Object.keys(document.entries)).toEqual([
      "2.29.2024",
      "12.31.2025",
      "1.1.2026",
      "weekend-1",
      "weekend-10",
      "this-week-1",
      "this-week-10",
      "this-month-12",
      "next-month-1",
    ]);
    expect(document.exportedAt).toBe(exportedAt.toISOString());
    expect(journalExportFilename(exportedAt)).toBe(
      "bulletjournal-2026-12-16.json",
    );

    const serialized = serializeJournalExport(document);
    expect(serialized.endsWith("\n")).toBe(true);
    expect(parseJournalExport(serialized)).toEqual({ ok: true, document });
  });

  it("sorts week numbers numerically", () => {
    expect(sortJournalKeys(["weekend-10", "weekend-2", "this-week-2"])).toEqual(
      ["weekend-2", "weekend-10", "this-week-2"],
    );
  });
});

describe("parseJournalExport", () => {
  it("accepts a byte-order mark and extra fields", () => {
    const raw = `\uFEFF${exportRaw({ "12.16.2026": "milk" }, { extra: true })}`;
    const parsed = parseJournalExport(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.entries).toEqual({ "12.16.2026": "milk" });
  });

  it("explains why a file cannot be imported", () => {
    expect(parseJournalExport("{")).toEqual({
      ok: false,
      error: "That file is not valid JSON.",
    });
    expect(parseJournalExport("[]")).toEqual({
      ok: false,
      error: "That file is not a bullet journal export.",
    });
    expect(parseJournalExport(JSON.stringify({ app: "other", version: 1 }))).toEqual(
      {
        ok: false,
        error: "That file is not a bullet journal export.",
      },
    );
    expect(
      parseJournalExport(JSON.stringify({ app: "bulletjournal", version: 2, entries: {} })),
    ).toEqual({
      ok: false,
      error: "That file is from a newer version of the journal.",
    });
    expect(
      parseJournalExport(JSON.stringify({ app: "bulletjournal", version: "1", entries: {} })),
    ).toEqual({
      ok: false,
      error: "That file is not a bullet journal export.",
    });
    expect(
      parseJournalExport(JSON.stringify({ app: "bulletjournal", version: 1, entries: [] })),
    ).toEqual({
      ok: false,
      error: "That file does not contain notes.",
    });
    expect(parseJournalExport(exportRaw({ nope: "x" })).ok).toBe(false);
    expect(parseJournalExport(exportRaw({ "12.16.2026": 4 })).ok).toBe(false);
    expect(parseJournalExport(exportRaw({ "12.16.2026": "" })).ok).toBe(false);
  });
});

describe("dailyKeyBounds", () => {
  it("returns the earliest and latest daily notes", () => {
    expect(
      dailyKeyBounds({
        "weekend-2": "rest",
        "3.1.2026": "march",
        "12.31.2025": "eve",
      }),
    ).toEqual({ earliest: "12.31.2025", latest: "3.1.2026" });
    expect(dailyKeyBounds({ "weekend-2": "rest" })).toBeNull();
  });
});

describe("describeJournalEntries", () => {
  it("names a single daily note by its date", () => {
    expect(describeJournalEntries({ "12.17.2026": "cancel arc" })).toBe(
      "1 note on Dec 17, 2026.",
    );
  });

  it("gives a range when every note is a daily note", () => {
    expect(
      describeJournalEntries({
        "12.31.2025": "eve",
        "1.1.2026": "day",
      }),
    ).toBe("2 notes, from Dec 31, 2025 to Jan 1, 2026.");
  });

  it("does not pretend week notes happened on the daily date", () => {
    expect(
      describeJournalEntries({
        "12.17.2026": "cancel arc",
        "this-week-51": "pack boxes",
      }),
    ).toBe("2 notes, including a daily note from Dec 17, 2026.");
  });

  it("describes week notes alone without a date", () => {
    expect(describeJournalEntries({ "weekend-51": "hike", "this-week-51": "pack" })).toBe(
      "2 notes.",
    );
  });
});

describe("compareJournals", () => {
  it("counts overlap and notes that exist only in this browser", () => {
    expect(
      compareJournals(
        { "12.16.2026": "here", "weekend-51": "stay" },
        { "12.16.2026": "file", "12.17.2026": "new" },
      ),
    ).toEqual({ incoming: 2, current: 2, overlap: 1, onlyHere: 1 });
  });
});

describe("applyJournalImport", () => {
  it("merges file notes over matching keys and keeps the rest", () => {
    const storage = createMemoryStorage({
      "1.1.2026": "old",
      "1.2.2026": "",
      "weekend-1": "stay",
      theme: "dark",
    });

    expect(
      applyJournalImport(storage, { "1.1.2026": "new", "1.3.2026": "added" }, "merge"),
    ).toEqual({ written: 2, removed: 0 });
    expect(storage.getItem("1.1.2026")).toBe("new");
    expect(storage.getItem("1.2.2026")).toBe("");
    expect(storage.getItem("weekend-1")).toBe("stay");
    expect(storage.getItem("1.3.2026")).toBe("added");
    expect(storage.getItem("theme")).toBe("dark");
  });

  it("replaces the journal without touching unrelated storage", () => {
    const storage = createMemoryStorage({
      "1.1.2026": "only here",
      "1.2.2026": "",
      theme: "dark",
    });

    expect(
      applyJournalImport(storage, { "1.3.2026": "from file" }, "replace"),
    ).toEqual({ written: 1, removed: 1 });
    expect(storage.getItem("1.1.2026")).toBeNull();
    expect(storage.getItem("1.2.2026")).toBeNull();
    expect(storage.getItem("1.3.2026")).toBe("from file");
    expect(storage.getItem("theme")).toBe("dark");
  });

  it("stops before deleting when a write fails", () => {
    const storage = createMemoryStorage({
      "1.1.2026": "keep",
      theme: "dark",
    });
    const write = storage.setItem.bind(storage);
    let writes = 0;
    storage.setItem = (key, value) => {
      writes++;
      if (writes === 2) {
        throw new DOMException("quota", "QuotaExceededError");
      }
      write(key, value);
    };

    expect(() =>
      applyJournalImport(
        storage,
        { "1.2.2026": "a", "1.3.2026": "b" },
        "replace",
      ),
    ).toThrow(DOMException);
    expect(storage.getItem("1.1.2026")).toBe("keep");
    expect(storage.getItem("1.2.2026")).toBe("a");
    expect(storage.getItem("theme")).toBe("dark");
  });

  it("refuses to write a key the journal cannot show", () => {
    const storage = createMemoryStorage({ "1.1.2026": "keep" });
    expect(() => applyJournalImport(storage, { theme: "dark" }, "replace")).toThrow(
      /unrecognized note/,
    );
    expect(storage.getItem("1.1.2026")).toBe("keep");
    expect(storage.getItem("theme")).toBeNull();
  });
});
