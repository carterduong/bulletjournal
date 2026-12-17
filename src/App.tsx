import { useState } from "react";
import { PlanArea } from "./components/PlanArea";
import { SettingsDialog } from "./components/SettingsDialog";
import { WeekSelector } from "./components/WeekSelector";
import { getCurrentWeekNumber } from "./utils/dateUtils";

export default function App() {
  const [weekNumber, setWeekNumber] = useState(() =>
    getCurrentWeekNumber(new Date()),
  );
  const [journalRevision, setJournalRevision] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="size-full flex flex-col gap-2 p-4">
      <div className="flex-1">
        <PlanArea weekNumber={weekNumber} journalRevision={journalRevision} />
      </div>
      <div className="flex-none">
        <WeekSelector
          selectedWeek={weekNumber}
          onWeekClick={setWeekNumber}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>
      {settingsOpen && (
        <SettingsDialog
          onClose={() => setSettingsOpen(false)}
          onImported={() => setJournalRevision((revision) => revision + 1)}
        />
      )}
    </div>
  );
}
