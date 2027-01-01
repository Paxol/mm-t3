import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek";
import type { Budget } from "@paxol/db";

import type { Period } from "~/components/Period";

dayjs.extend(isoWeek);

/**
 * The week, from Monday, or the month that a budget covers on the given day.
 * The offset moves it by that many weeks or months.
 */
export function budgetPeriod(
  type: Budget["type"],
  day: string,
  offset = 0,
): Period {
  const [step, unit] =
    type === "MONTHLY"
      ? (["month", "month"] as const)
      : (["week", "isoWeek"] as const);
  const date = dayjs(day).add(offset, step);

  return {
    from: date.startOf(unit).toISOString(),
    to: date.endOf(unit).toISOString(),
  };
}
