import { FC, useMemo, useSyncExternalStore } from "react";
import dayjs from "dayjs";
import { atom, useAtomValue, useSetAtom } from "jotai";
import Datepicker from "react-tailwindcss-datepicker";

/** First and last instant of the days being looked at, as ISO strings. */
export type Period = { from: string; to: string };

/**
 * The period the user picked, shared by every page, or null for the current
 * month. It's wrapped so that clearing always makes a new value, even when
 * there was nothing to clear: the picker empties itself on clear, and only a
 * new value makes it show the month again.
 */
const pickedAtom = atom<{ period: Period | null }>({ period: null });

const startOfCurrentMonth = () => dayjs().startOf("month").toISOString();

// The month can end while the app is in the background
function onReturnToApp(callback: () => void) {
  window.addEventListener("focus", callback);
  document.addEventListener("visibilitychange", callback);
  return () => {
    window.removeEventListener("focus", callback);
    document.removeEventListener("visibilitychange", callback);
  };
}

/** The selected period: what the user picked, otherwise the current month. */
export function usePeriod(): Period {
  const picked = useAtomValue(pickedAtom);
  const month = useSyncExternalStore(
    onReturnToApp,
    startOfCurrentMonth,
    startOfCurrentMonth,
  );

  return useMemo(
    () =>
      picked.period ?? {
        from: month,
        to: dayjs(month).endOf("month").toISOString(),
      },
    [picked, month],
  );
}

/** Changes the selected period. Clearing it goes back to the current month. */
export const PeriodPicker: FC = () => {
  const period = usePeriod();
  const setPicked = useSetAtom(pickedAtom);

  const value = useMemo(
    () => ({
      startDate: new Date(period.from),
      endDate: new Date(period.to),
    }),
    [period],
  );

  return (
    <Datepicker
      useRange={false}
      value={value}
      i18n="it"
      separator="→"
      inputClassName="relative transition-all duration-300 py-2.5 pl-4 pr-14 w-full border-gray-300 dark:border-slate-600 rounded-lg tracking-wide font-light text-sm placeholder-gray-400 bg-input text-foreground focus:ring disabled:opacity-40 disabled:cursor-not-allowed focus:border-blue-500 focus:ring-blue-500/20 font-normal"
      toggleClassName="absolute right-0 h-full px-3 text-gray-400 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed"
      displayFormat="DD/MM/YYYY"
      onChange={(v) =>
        setPicked({
          period:
            v?.startDate && v.endDate
              ? {
                  from: dayjs(v.startDate).startOf("day").toISOString(),
                  to: dayjs(v.endDate).endOf("day").toISOString(),
                }
              : null,
        })
      }
    />
  );
};
