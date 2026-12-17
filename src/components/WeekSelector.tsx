import type { MouseEvent } from "react";
import { getCurrentWeekNumber, getNumberOfWeeks } from "../utils/dateUtils";

type WeekSelectorProps = {
  selectedWeek: number;
  onWeekClick: (week: number) => void;
  onOpenSettings: () => void;
};

const WeekSelector = ({
  selectedWeek,
  onWeekClick,
  onOpenSettings,
}: WeekSelectorProps) => {
  const now = new Date();
  const currentWeek = getCurrentWeekNumber(now);
  const currentYear = now.getFullYear();
  const numberOfWeeks = getNumberOfWeeks(now);
  const percentage = ((currentWeek / numberOfWeeks) * 100) | 0;

  const weeksArray = Array.from({ length: numberOfWeeks }, (_, i) => i + 1);

  function handleWeekClick(e: MouseEvent<HTMLLIElement>) {
    onWeekClick(Number(e.currentTarget.id));
  }

  return (
    <div className="col-span-6 flex select-none items-center justify-between gap-3">
      <span className="flex shrink-0 items-center gap-3">
        <span className="text-xs">{currentYear}</span>
        <button
          type="button"
          className="cursor-pointer px-1 py-1 text-xs text-black underline decoration-transparent underline-offset-2 hover:decoration-current focus:outline-none focus-visible:shadow-[0_0_2px_2px_var(--color-focus)] dark:text-gray-300"
          onClick={onOpenSettings}
        >
          Settings
        </button>
      </span>

      <span className="flex min-w-0 flex-row items-center gap-4">
        <ol className="m-0 min-w-0 list-none cursor-pointer overflow-x-auto p-0 whitespace-nowrap">
          {weeksArray.map((i) => (
            <li
              key={i}
              className={`inline px-[2px] text-xs tabular-nums ${i === selectedWeek ? "text-black dark:text-gray-300" : "text-gray-300 hover:text-black dark:hover:text-gray-300"}`}
              id={String(i)}
              onClick={handleWeekClick}
            >
              {String(i).padStart(2, "0")}
              {i === currentWeek ? "*" : ""}
            </li>
          ))}
        </ol>
        <span className="text-xs">{percentage}%</span>
      </span>
    </div>
  );
};

export { WeekSelector };
