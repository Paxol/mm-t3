import dayjs from "dayjs";
import type { TransactionWithJoins } from "@paxol/api/src/types";

import type { Period } from "~/components/Period";

/**
 * Cash flow: the only code that decides which transactions count as income or
 * expenses, and adds them up.
 *
 * The type of a transaction decides, never its category: older versions could
 * leave a category on transfers. Its `future` flag doesn't matter either, as it
 * only tells the ledger whether the wallet balance includes the transaction.
 */

type Countable = Pick<
  TransactionWithJoins,
  "type" | "amount" | "date" | "category"
>;

export type CategoryTotal<T = TransactionWithJoins> = {
  id: string;
  name: string;
  value: number;
  transactions: T[];
};

export type CashFlow<T = TransactionWithJoins> = {
  income: number;
  expenses: number;
  /** Income minus expenses. */
  net: number;
  /** Leaves out the categories the user excluded from the saving rate. */
  saving: {
    income: number;
    expenses: number;
    /** The part of the income that wasn't spent, or null without income. */
    rate: number | null;
  };
  /** Largest first. */
  categories: { in: CategoryTotal<T>[]; out: CategoryTotal<T>[] };
};

/** Adds up the transactions, or only those in the period if there is one. */
export function sumUp<T extends Countable>(
  transactions: T[],
  period?: Period,
): CashFlow<T> {
  const total = { in: 0, out: 0 };
  const saving = { in: 0, out: 0 };
  const categories = {
    in: new Map<string, CategoryTotal<T>>(),
    out: new Map<string, CategoryTotal<T>>(),
  };

  for (const { transaction, direction } of counted(transactions, period)) {
    const { amount, category } = transaction;

    total[direction] += amount;
    if (category?.atBalance !== false) saving[direction] += amount;
    if (!category) continue;

    const categoryTotal = categories[direction].get(category.id);
    if (categoryTotal) {
      categoryTotal.value += amount;
      categoryTotal.transactions.push(transaction);
    } else {
      categories[direction].set(category.id, {
        id: category.id,
        name: category.name,
        value: amount,
        transactions: [transaction],
      });
    }
  }

  return {
    income: total.in,
    expenses: total.out,
    net: total.in - total.out,
    saving: {
      income: saving.in,
      expenses: saving.out,
      rate: saving.in > 0 ? (saving.in - saving.out) / saving.in : null,
    },
    categories: {
      in: largestFirst(categories.in),
      out: largestFirst(categories.out),
    },
  };
}

export type DayTotals = {
  /** YYYY-MM-DD */
  day: string;
  income: number;
  expenses: number;
  net: number;
};

/**
 * The totals since the start of the period, for each of its days up to today.
 * It's empty if the period hasn't started.
 */
export function runningTotals(
  transactions: Countable[],
  period: Period,
): DayTotals[] {
  const byDay = new Map<string, { in: number; out: number }>();
  for (const { transaction, direction } of counted(transactions, period)) {
    const day = toDay(transaction.date);
    const totals = byDay.get(day) ?? { in: 0, out: 0 };
    totals[direction] += transaction.amount;
    byDay.set(day, totals);
  }

  const end = Math.min(dayjs(period.to).valueOf(), endOfToday());
  const days: DayTotals[] = [];
  let income = 0;
  let expenses = 0;

  for (
    let date = dayjs(period.from);
    date.valueOf() <= end;
    date = date.add(1, "day")
  ) {
    const day = toDay(date);
    income += byDay.get(day)?.in ?? 0;
    expenses += byDay.get(day)?.out ?? 0;
    days.push({ day, income, expenses, net: income - expenses });
  }

  return days;
}

/** The transactions that count, each with its direction. */
function counted<T extends Countable>(
  transactions: T[],
  period?: Period,
): { transaction: T; direction: "in" | "out" }[] {
  const from = period ? dayjs(period.from).valueOf() : -Infinity;
  const to = Math.min(
    period ? dayjs(period.to).valueOf() : Infinity,
    endOfToday(),
  );

  return transactions.flatMap((transaction) => {
    const { type, date } = transaction;
    if (type !== "i" && type !== "o") return [];
    if (date.getTime() < from || date.getTime() > to) return [];

    return [{ transaction, direction: type === "i" ? "in" : "out" }];
  });
}

/** Transactions count from the day they are dated, whatever the time. */
const endOfToday = () => dayjs().endOf("day").valueOf();

const toDay = (date: Date | dayjs.Dayjs) => dayjs(date).format("YYYY-MM-DD");

function largestFirst<T>(totals: Map<string, CategoryTotal<T>>) {
  return [...totals.values()].sort(
    (a, b) => b.value - a.value || a.name.localeCompare(b.name),
  );
}
