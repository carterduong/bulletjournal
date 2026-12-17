import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type SyntheticEvent,
} from "react";
import {
  applyJournalImport,
  compareJournals,
  createJournalExport,
  describeJournalEntries,
  journalExportFilename,
  parseJournalExport,
  readJournalEntries,
  serializeJournalExport,
  type ImportMode,
  type JournalComparison,
  type JournalEntries,
} from "../utils/journalTransfer";

type SettingsDialogProps = {
  onClose: () => void;
  onImported: () => void;
};

type ChosenFile = {
  name: string;
  entries: JournalEntries;
};

type ImportStep =
  | { kind: "choose" }
  | { kind: "preview"; file: ChosenFile }
  | { kind: "confirm-replace"; file: ChosenFile }
  | { kind: "done"; written: number; removed: number };

const MAX_IMPORT_BYTES = 4_500_000;

function notesLabel(count: number): string {
  return `${count} ${count === 1 ? "note" : "notes"}`;
}

function overlapSentence(count: number): string {
  if (count === 0) return "None of these notes are in this browser yet.";
  if (count === 1) return "1 note already in this browser will be updated.";
  return `${count} notes already in this browser will be updated.`;
}

function addedSentence(comparison: JournalComparison): string | null {
  const added = comparison.incoming - comparison.overlap;
  if (added <= 0 || comparison.overlap === 0) return null;
  if (added === 1) return "1 note will be added.";
  return `${added} notes will be added.`;
}

function onlyHereSentence(count: number): string {
  if (count === 1) {
    return "1 note only in this browser stays if you merge, and is deleted if you replace.";
  }
  return `${count} notes only in this browser stay if you merge, and are deleted if you replace.`;
}

function replaceWarning(comparison: JournalComparison): string {
  if (comparison.incoming === 0) {
    return `This deletes ${notesLabel(comparison.current)} saved in this browser. This cannot be undone.`;
  }

  const overwrite =
    comparison.overlap > 0
      ? `overwrites ${notesLabel(comparison.overlap)} with the file`
      : null;
  const remove =
    comparison.onlyHere > 0
      ? `deletes ${notesLabel(comparison.onlyHere)} ${
          comparison.onlyHere === 1 ? "that is" : "that are"
        } only in this browser`
      : null;

  if (remove && overwrite) {
    return `This ${remove}, and ${overwrite}. This cannot be undone.`;
  }
  if (remove) return `This ${remove}. This cannot be undone.`;
  if (overwrite) return `This ${overwrite}. This cannot be undone.`;
  return "This fills this browser with the notes from the file.";
}

function importErrorMessage(caught: unknown): string {
  if (
    caught instanceof DOMException &&
    (caught.name === "QuotaExceededError" || caught.name === "NS_ERROR_DOM_QUOTA_REACHED")
  ) {
    return "This browser ran out of room before the import finished. Notes from the file may be only partly saved, and notes that were already here were not deleted.";
  }
  return "The import stopped before it finished. Notes that were already in this browser were not deleted.";
}

function downloadExport(entries: JournalEntries): string {
  const exportedAt = new Date();
  const payload = createJournalExport(entries, exportedAt);
  const url = URL.createObjectURL(
    new Blob([serializeJournalExport(payload)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = journalExportFilename(exportedAt);
  document.body.append(link);
  link.click();
  link.remove();
  return url;
}

const primaryButtonClass =
  "cursor-pointer rounded-lg bg-(--color-action-bg) px-3 py-2 text-(--color-action-text) hover:bg-(--color-action-hover) focus:outline-none focus-visible:shadow-[0_0_2px_2px_var(--color-focus)] disabled:cursor-not-allowed disabled:opacity-50";

const quietButtonClass =
  "cursor-pointer rounded-lg px-3 py-2 hover:bg-(--color-menu-hover) focus:outline-none focus-visible:shadow-[0_0_2px_2px_var(--color-focus)] disabled:cursor-not-allowed disabled:opacity-50";

function SettingsDialog({ onClose, onImported }: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dragDepth = useRef(0);
  const readId = useRef(0);
  const importing = useRef(false);
  const downloadUrl = useRef<string | null>(null);
  const [browserEntries, setBrowserEntries] = useState(() =>
    readJournalEntries(localStorage),
  );
  const [step, setStep] = useState<ImportStep>({ kind: "choose" });
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      dialog.close();
      const url = downloadUrl.current;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
  }, []);

  const browserCount = Object.keys(browserEntries).length;

  function refreshBrowserEntries() {
    setBrowserEntries(readJournalEntries(localStorage));
  }

  async function readFile(file: File) {
    const id = ++readId.current;
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError("That file is too large to import.");
      setStep({ kind: "choose" });
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      if (id !== readId.current) return;
      setError("That file couldn't be read.");
      setStep({ kind: "choose" });
      return;
    }

    if (id !== readId.current) return;
    const parsed = parseJournalExport(text);
    if (!parsed.ok) {
      setError(parsed.error);
      setStep({ kind: "choose" });
      return;
    }

    setStep({
      kind: "preview",
      file: { name: file.name, entries: parsed.document.entries },
    });
  }

  function acceptFiles(files: FileList | null | undefined) {
    if (!files || files.length === 0) {
      setError("Drop a journal file.");
      return;
    }
    if (files.length > 1) {
      setError("Drop one journal file at a time.");
      return;
    }
    const file = files[0];
    if (file) void readFile(file);
  }

  function commit(mode: ImportMode, file: ChosenFile) {
    if (importing.current) return;
    importing.current = true;
    try {
      const result = applyJournalImport(localStorage, file.entries, mode);
      refreshBrowserEntries();
      setError(null);
      setStep({ kind: "done", written: result.written, removed: result.removed });
      onImported();
    } catch (caught) {
      refreshBrowserEntries();
      onImported();
      setError(importErrorMessage(caught));
    } finally {
      importing.current = false;
    }
  }

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (step.kind === "confirm-replace") {
      setStep({ kind: "preview", file: step.file });
      return;
    }
    onClose();
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) onClose();
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    acceptFiles(event.dataTransfer.files);
  }

  const chosenFile =
    step.kind === "preview" || step.kind === "confirm-replace" ? step.file : null;
  const comparison = chosenFile
    ? compareJournals(browserEntries, chosenFile.entries)
    : null;
  const added =
    step.kind === "preview" && comparison ? addedSentence(comparison) : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      className="m-auto max-h-[calc(100%-2rem)] w-[min(28rem,calc(100%-2rem))] overflow-y-auto rounded-lg border border-(--color-menu-border) bg-(--color-menu-bg) p-5 text-left text-sm leading-normal text-(--color-menu-text) shadow-lg backdrop:bg-black/40"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (event.target !== event.currentTarget) return;
        if (step.kind === "confirm-replace" || step.kind === "done") return;
        acceptFiles(event.dataTransfer.files);
      }}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id="settings-title" className="text-base">
          Settings
        </h2>
        <button type="button" className={quietButtonClass} onClick={onClose}>
          Close
        </button>
      </div>

      <p>
        Notes are saved in this browser. Export a file to move them to another
        browser, then import that file there.
      </p>

      <section className="mt-5">
        <h3 className="text-xs font-normal uppercase tracking-wide">
          In this browser
        </h3>
        <p className="mt-2">
          {browserCount === 0 ? "No notes yet." : `${notesLabel(browserCount)} saved.`}
        </p>
        <button
          type="button"
          className={`${primaryButtonClass} mt-3`}
          disabled={browserCount === 0}
          onClick={() => {
            if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
            downloadUrl.current = downloadExport(browserEntries);
          }}
        >
          Export
        </button>
      </section>

      <section className="mt-5 border-t border-(--color-menu-border) pt-5">
        <h3 className="text-xs font-normal uppercase tracking-wide">
          Bring in a file
        </h3>

        {error && (
          <p role="alert" className="mt-3">
            {error}
          </p>
        )}

        {step.kind === "choose" && (
          <div
            className={`mt-3 rounded-lg border border-dashed border-(--color-menu-border) p-4 ${
              dragging ? "bg-(--color-menu-hover)" : ""
            }`}
            onDragEnter={handleDragEnter}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <p>Drop a journal file here, or choose one.</p>
            <FilePicker className={`${primaryButtonClass} mt-3 inline-block`} onFile={readFile}>
              Choose file
            </FilePicker>
          </div>
        )}

        {step.kind === "preview" && comparison && (
          <div className="mt-3 flex flex-col gap-3">
            <p className="break-all">{step.file.name}</p>
            <p>{describeJournalEntries(step.file.entries)}</p>
            {comparison.incoming > 0 && <p>{overlapSentence(comparison.overlap)}</p>}
            {added && <p>{added}</p>}
            {comparison.onlyHere > 0 && <p>{onlyHereSentence(comparison.onlyHere)}</p>}
            {comparison.incoming === 0 && (
              <p>This file has no notes. Replacing would delete the notes in this browser.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryButtonClass}
                disabled={comparison.incoming === 0}
                onClick={() => commit("merge", step.file)}
              >
                Merge notes
              </button>
              <button
                type="button"
                className={quietButtonClass}
                disabled={comparison.incoming === 0 && comparison.current === 0}
                onClick={() => setStep({ kind: "confirm-replace", file: step.file })}
              >
                {comparison.onlyHere > 0 || comparison.incoming === 0
                  ? "Delete and replace"
                  : "Replace notes"}
              </button>
            </div>
            <FilePicker className={`${quietButtonClass} self-start`} onFile={readFile}>
              Choose a different file
            </FilePicker>
          </div>
        )}

        {step.kind === "confirm-replace" && comparison && (
          <div className="mt-3 flex flex-col gap-3">
            <p className="break-all">{step.file.name}</p>
            <p>{replaceWarning(comparison)}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={quietButtonClass}
                autoFocus
                onClick={() => setStep({ kind: "preview", file: step.file })}
              >
                Back
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                onClick={() => commit("replace", step.file)}
              >
                {comparison.onlyHere > 0 || comparison.incoming === 0
                  ? "Delete and replace"
                  : "Replace notes"}
              </button>
            </div>
          </div>
        )}

        {step.kind === "done" && (
          <div className="mt-3 flex flex-col gap-3" role="status">
            <p>
              {step.written === 0
                ? "The file had no notes to import."
                : `Imported ${notesLabel(step.written)} into this browser.`}
            </p>
            {step.removed > 0 && (
              <p>
                Removed {notesLabel(step.removed)} that{" "}
                {step.removed === 1 ? "was" : "were"} not in the file.
              </p>
            )}
            <button
              type="button"
              className={`${quietButtonClass} self-start`}
              onClick={() => {
                setError(null);
                setStep({ kind: "choose" });
              }}
            >
              Import another file
            </button>
          </div>
        )}
      </section>
    </dialog>
  );
}

function FilePicker({
  className,
  children,
  onFile,
}: {
  className: string;
  children: string;
  onFile: (file: File) => void;
}) {
  return (
    <label className={className}>
      {children}
      <input
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

export { SettingsDialog };
