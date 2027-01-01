import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runningTotals, sumUp } from "~/utils/cashFlow";

const category = (id: string, type: "in" | "out", atBalance = true) => ({
  id,
  name: id,
  type,
  atBalance,
  color: "",
  userid: "u1",
  oldId: null,
});
const salary = category("Stipendio", "in");
const food = category("Spesa", "out");
const house = category("Casa", "out");
const refunds = category("Rimborsi", "in", false);
const advances = category("Anticipi", "out", false);

const row =
  (type: string) =>
  (
    amount: number,
    category: typeof food | null,
    date = new Date(2027, 0, 5, 9),
  ) => ({ type, amount, category, date });
const income = row("i");
const expense = row("o");
const transfer = row("t");

const january = {
  from: new Date(2027, 0, 1).toISOString(),
  to: new Date(2027, 0, 31, 23, 59, 59, 999).toISOString(),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 20, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sumUp", () => {
  it("adds up income and expenses, and what is left", () => {
    expect(
      sumUp([income(100, salary), expense(30, food), expense(20, house)]),
    ).toMatchObject({ income: 100, expenses: 50, net: 50 });
  });

  it("leaves out transfers, even with a category from when they were expenses", () => {
    const totals = sumUp([transfer(40, food), transfer(5, null)]);

    expect(totals).toMatchObject({ income: 0, expenses: 0, net: 0 });
    expect(totals.categories).toEqual({ in: [], out: [] });
  });

  it("counts a transaction from the day it is dated", () => {
    const totals = sumUp([
      expense(1, food, new Date(2027, 0, 19)),
      expense(2, food, new Date(2027, 0, 20, 23)),
      expense(4, food, new Date(2027, 0, 21)),
    ]);

    expect(totals.expenses).toBe(3);
  });

  it("counts an old transaction that was recorded as future", () => {
    const old = { ...expense(8, food), future: true };

    expect(sumUp([old]).expenses).toBe(8);
  });

  it("only looks at the given period, first and last instant included", () => {
    vi.setSystemTime(new Date(2027, 1, 20));
    const totals = sumUp(
      [
        expense(1, food, new Date(2026, 11, 31, 23, 59)),
        expense(2, food, new Date(january.from)),
        expense(4, food, new Date(january.to)),
        expense(8, food, new Date(2027, 1, 1)),
      ],
      january,
    );

    expect(totals.expenses).toBe(6);
  });

  it("lists categories by direction, largest first, with their transactions", () => {
    const [a, b, c, d] = [
      expense(10, food),
      expense(25, house),
      expense(20, food),
      income(100, salary),
    ] as const;

    expect(sumUp([a, b, c, d]).categories).toEqual({
      in: [
        { id: "Stipendio", name: "Stipendio", value: 100, transactions: [d] },
      ],
      out: [
        { id: "Spesa", name: "Spesa", value: 30, transactions: [a, c] },
        { id: "Casa", name: "Casa", value: 25, transactions: [b] },
      ],
    });
  });

  it("leaves categories out of the saving rate only", () => {
    const totals = sumUp([
      income(100, salary),
      income(50, refunds),
      expense(25, food),
      expense(60, advances),
    ]);

    expect(totals.saving).toEqual({ income: 100, expenses: 25, rate: 0.75 });
    expect(totals).toMatchObject({ income: 150, expenses: 85, net: 65 });
  });

  it("has no saving rate without income", () => {
    expect(sumUp([]).saving.rate).toBeNull();
    expect(sumUp([expense(10, food)]).saving.rate).toBeNull();
  });
});

describe("runningTotals", () => {
  const at = (day: number, hour = 9) => new Date(2027, 0, day, hour);

  it("carries the totals through every day up to today", () => {
    const days = runningTotals(
      [
        income(100, salary, at(2)),
        expense(10, food, at(2, 23)),
        transfer(500, food, at(3)),
        expense(5, food, at(4, 0)),
      ],
      january,
    );

    expect(days).toHaveLength(20);
    expect(days[0]).toEqual({
      day: "2027-01-01",
      income: 0,
      expenses: 0,
      net: 0,
    });
    expect(days[1]).toMatchObject({ income: 100, expenses: 10, net: 90 });
    expect(days[2]).toMatchObject({ net: 90 });
    expect(days[3]).toMatchObject({ day: "2027-01-04", net: 85 });
    expect(days[19]).toEqual({
      day: "2027-01-20",
      income: 100,
      expenses: 15,
      net: 85,
    });
  });

  it("covers a whole past period, through a change to summer time", () => {
    vi.setSystemTime(new Date(2027, 5, 1));
    const days = runningTotals([expense(3, food, new Date(2027, 2, 31, 23))], {
      from: new Date(2027, 2, 1).toISOString(),
      to: new Date(2027, 2, 31, 23, 59, 59, 999).toISOString(),
    });

    expect(days).toHaveLength(31);
    expect(days.at(-2)?.expenses).toBe(0);
    expect(days.at(-1)).toMatchObject({ day: "2027-03-31", expenses: 3 });
  });

  it("ignores transactions outside the period", () => {
    const days = runningTotals(
      [expense(1, food, new Date(2026, 11, 31)), expense(2, food, at(1))],
      january,
    );

    expect(days[0]?.expenses).toBe(2);
    expect(days.at(-1)?.expenses).toBe(2);
  });

  it("is empty for a period that hasn't started", () => {
    expect(
      runningTotals([], {
        from: new Date(2027, 1, 1).toISOString(),
        to: new Date(2027, 1, 28).toISOString(),
      }),
    ).toEqual([]);
  });
});
