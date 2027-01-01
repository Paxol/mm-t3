import type { FC } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import dayjs from "dayjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transformer } from "@paxol/api/transformer";

import { api } from "~/utils/api";
import { budgetPeriod } from "~/utils/budgetPeriod";
import BudgetPage from "~/pages/budget";

const { charts } = vi.hoisted(() => {
  // The clocks have to change in the tests, wherever they run
  process.env.TZ = "Europe/Rome";
  // Stand-in for a browser feature that jsdom lacks
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { charts: { line: [] as Record<string, unknown>[] } };
});
vi.mock("@formkit/auto-animate/react", () => ({
  useAutoAnimate: () => [() => undefined],
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Test" } } }),
}));
// Nothing has a size in jsdom, so the chart wouldn't draw: keep its data
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: JSX.Element }) => children,
  LineChart: ({ data }: { data: Record<string, unknown>[] }) => {
    charts.line = data;
    return null;
  },
}));

describe("budgetPeriod", () => {
  const days = (...args: Parameters<typeof budgetPeriod>) => {
    const { from, to } = budgetPeriod(...args);
    return [from, to].map((i) => dayjs(i).format("YYYY-MM-DD HH:mm:ss.SSS"));
  };
  const span = (first: string, last: string) => [
    `${first} 00:00:00.000`,
    `${last} 23:59:59.999`,
  ];

  it("runs a week from Monday to Sunday, across months and years", () => {
    const week = span("2026-12-28", "2027-01-03");
    expect(days("WEEKLY", "2026-12-28")).toEqual(week);
    expect(days("WEEKLY", "2027-01-01")).toEqual(week);
    expect(days("WEEKLY", "2027-01-03")).toEqual(week);
    expect(days("WEEKLY", "2027-01-04")).toEqual(
      span("2027-01-04", "2027-01-10"),
    );
  });

  it("runs a month for as long as it is", () => {
    expect(days("MONTHLY", "2027-01-15")).toEqual(
      span("2027-01-01", "2027-01-31"),
    );
    expect(days("MONTHLY", "2028-02-15")).toEqual(
      span("2028-02-01", "2028-02-29"),
    );
  });

  it("moves by whole weeks and months, even from the 31st", () => {
    expect(days("WEEKLY", "2027-01-01", -1)).toEqual(
      span("2026-12-21", "2026-12-27"),
    );
    expect(days("MONTHLY", "2027-03-31", -1)).toEqual(
      span("2027-02-01", "2027-02-28"),
    );
    expect(days("MONTHLY", "2027-01-31", 1)).toEqual(
      span("2027-02-01", "2027-02-28"),
    );
  });

  it("starts and ends at midnight when the clocks change", () => {
    expect(days("WEEKLY", "2027-03-28")).toEqual(
      span("2027-03-22", "2027-03-28"),
    );
    expect(days("WEEKLY", "2027-10-31")).toEqual(
      span("2027-10-25", "2027-10-31"),
    );
  });
});

/**
 * The real page and tRPC client, on top of a fake network that answers with the
 * transactions in the requested range, like the real one.
 */
describe("the budget page", () => {
  const category = { id: "c1", name: "Spesa", type: "out", atBalance: true };
  const expense = (amount: number, date: Date) => ({
    id: `${amount}`,
    type: "o",
    description: "",
    amount,
    date,
    future: false,
    categoryId: category.id,
    category,
  });
  const budget = (type: string, amount: number) => ({
    id: type,
    type,
    amount,
    categoryId: category.id,
    category,
  });
  const transactions = [
    expense(5, new Date(2026, 11, 27, 9)),
    expense(30, new Date(2026, 11, 29, 9)),
    expense(12, new Date(2027, 0, 1, 9)),
  ];
  const budgets = [budget("MONTHLY", 200), budget("WEEKLY", 100)];

  const App = api.withTRPC(BudgetPage) as FC<{ pageProps: object }>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    charts.line = [];

    vi.stubGlobal("fetch", async (url: string) => {
      const { pathname, searchParams } = new URL(url, "http://localhost");
      const inputs = JSON.parse(searchParams.get("input") ?? "{}");
      const body = pathname
        .split("/")
        .pop()
        ?.split(",")
        .map((path, i) => {
          let data: unknown = [];
          if (path === "categories.get") data = [category];
          if (path === "budgets.get") data = budgets;
          if (path === "transactions.getRange") {
            const { from, to } = transformer.deserialize<{
              from: string;
              to: string;
            }>(inputs[i]);
            data = transactions.filter(
              ({ date }) => date >= new Date(from) && date <= new Date(to),
            );
          }
          return { result: { data: transformer.serialize(data) } };
        });
      return { json: async () => body };
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("counts the whole week in the card and the graph, and only the month in the monthly card", async () => {
    render(<App pageProps={{}} />);
    await screen.findByText("12.00 / 200.00 €");

    fireEvent.click(screen.getByText("42.00 / 100.00 €"));
    await screen.findByText("28/12 - 03/01");
    expect(charts.line.map((day) => day.current)).toEqual([
      0,
      30,
      30,
      30,
      42,
      undefined,
      undefined,
    ]);
    expect(charts.line.at(-1)).toMatchObject({ day: 7, previous: 5 });

    fireEvent.click(screen.getByRole("button", { name: "<-" }));
    await screen.findByText("21/12 - 27/12");
  });

  it("starts the new week while the app stays open", async () => {
    render(<App pageProps={{}} />);
    await screen.findByText("42.00 / 100.00 €");

    vi.setSystemTime(new Date(2027, 0, 4, 9));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));

    await screen.findByText("0.00 / 100.00 €");
    await waitFor(() => screen.getByText("12.00 / 200.00 €"));
  });
});
