import type { FC } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transformer } from "@paxol/api/transformer";

import { api } from "~/utils/api";
import Dashboard from "~/pages";
import Budget from "~/pages/budget";
import Export from "~/pages/export";
import Grafici from "~/pages/grafici";
import Transazioni from "~/pages/transazioni";

/**
 * The real pages and tRPC client, on top of a fake network that always answers
 * with the same transactions: every page has to count them the same way.
 */

const { downloads, charts } = vi.hoisted(() => {
  // Stand-in for a browser feature that jsdom lacks
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return {
    downloads: [] as string[],
    charts: {} as Record<"area" | "line", Record<string, unknown>[]>,
  };
});
vi.mock("@formkit/auto-animate/react", () => ({
  useAutoAnimate: () => [() => undefined],
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Test" } } }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("export-to-csv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("export-to-csv")>()),
  download: () => (csv: string) => downloads.push(csv),
}));
// Nothing has a size in jsdom, so the charts wouldn't draw: keep their data
vi.mock("recharts", async (importOriginal) => {
  type Props = { data: Record<string, unknown>[] };
  const keep = (name: keyof typeof charts) =>
    function Chart({ data }: Props) {
      charts[name] = data;
      return null;
    };
  return {
    ...(await importOriginal<typeof import("recharts")>()),
    ResponsiveContainer: ({ children }: { children: JSX.Element }) => children,
    AreaChart: keep("area"),
    LineChart: keep("line"),
    PieChart: () => null,
  };
});

const category = { id: "c1", name: "Spesa", type: "out", atBalance: true };
const wallet = { id: "w1", name: "Banca", type: 0, currentValue: 0 };
const row = (id: string, type: string, amount: number, day: number) => ({
  id,
  type,
  description: id,
  amount,
  date: new Date(2027, 0, day, 9),
  future: false,
  categoryId: category.id,
  category,
  walletId: wallet.id,
  wallet,
  walletToId: null,
  walletTo: null,
});
const transactions = [
  row("Mercato", "o", 30, 5),
  // An expense turned into a transfer by an older version, category and all
  row("Giroconto", "t", 500, 6),
  // Moved to a future date by an older version, and that date has passed
  { ...row("Bolletta", "o", 12, 18), future: true },
];
const budget = (id: string, type: string) => ({
  id,
  type,
  amount: 100,
  categoryId: category.id,
  category,
});

const answers: Record<string, unknown> = {
  "categories.get": [category],
  "wallets.get": [wallet],
  "budgets.get": [budget("b1", "MONTHLY"), budget("b2", "WEEKLY")],
  "transactions.getRange": transactions,
  "dashboard.transactions": transactions,
  "dashboard.latestTransactions": [],
};

function open(Page: FC) {
  const App = api.withTRPC((() => (
    <Provider>
      <Page />
    </Provider>
  )) as FC) as FC<{ pageProps: object }>;
  render(<App pageProps={{}} />);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 20, 12));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string) => {
    const paths = new URL(url, "http://localhost").pathname.split("/").pop();
    const body = paths?.split(",").map((path) => ({
      result: { data: transformer.serialize(answers[path] ?? []) },
    }));
    return { json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("without income, and with rows left by older versions", () => {
  it("the dashboard shows the same expenses in total and by category", async () => {
    open(Dashboard as FC);
    await waitFor(() => expect(screen.getAllByText("€ 42.00")).toHaveLength(2));
  });

  it("a day with only a transfer adds up to nothing", async () => {
    open(Transazioni as FC);
    const day = await screen.findByText("06/01/2027");
    expect(day.parentElement?.textContent).toContain("∑ 0.00");
  });

  it("the charts count the expenses, and have no saving rate", async () => {
    open(Grafici as FC);
    await screen.findAllByText(/Uscite: 42\.00/);
    expect(document.body.textContent).toContain("Tasso di risparmio: –");
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });

  it("the cash flow line reaches today", async () => {
    open(Grafici as FC);
    await screen.findAllByText(/Uscite/);
    expect(charts.area).toHaveLength(20);
    expect(charts.area.at(-1)).toEqual({ name: "20", value: -42 });
  });

  it("the CSV exports the expenses", async () => {
    open(Export);
    fireEvent.click(
      await screen.findByRole("button", { name: /sum of transactions/ }),
    );
    expect(downloads.at(-1)).toContain('"Spesa",42');
  });

  it("budgets count the expenses, in the cards and in the graph", async () => {
    open(Budget as FC);
    await screen.findByText("12.00 / 100.00 €");
    fireEvent.click(screen.getByText("42.00 / 100.00 €"));
    await screen.findByText(/Dettagli budget/);

    await waitFor(() => expect(charts.line).toHaveLength(31));
    expect(charts.line[19]).toMatchObject({ day: 20, current: 42 });
    expect(charts.line[20]).toMatchObject({ day: 21, current: undefined });
  });
});
