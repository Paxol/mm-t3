import type { FC } from "react";
import {
  act,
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
import Export from "~/pages/export";
import Grafici from "~/pages/grafici";
import Transazioni from "~/pages/transazioni";

const { downloads } = vi.hoisted(() => {
  // Stand-in for a browser feature that jsdom lacks
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { downloads: [] as string[] };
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

/**
 * The real pages, date picker and tRPC client, on top of a fake network that
 * answers with the transactions in the requested range, like the real one.
 */

const category = { id: "c1", name: "Spesa", type: "out", atBalance: true };
const expense = (description: string, amount: number, date: Date) => ({
  id: description,
  type: "o",
  description,
  amount,
  date,
  future: false,
  categoryId: category.id,
  category,
  walletId: "w1",
  wallet: { id: "w1", name: "Banca" },
  walletToId: null,
  walletTo: null,
});

const pages = { Transazioni, Grafici, Export };
const App = api.withTRPC((({ page }: { page: keyof typeof pages }) => {
  const Page = pages[page];
  return (
    <Provider>
      <Page />
    </Provider>
  );
}) as FC) as FC<{ page: keyof typeof pages; pageProps: object }>;

let transactions: ReturnType<typeof expense>[];
let requested: string[];

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const inputText = () =>
  screen.getByPlaceholderText<HTMLInputElement>(/DD\/MM\/YYYY/).value;

function open(page: keyof typeof pages) {
  const { rerender } = render(<App page={page} pageProps={{}} />);
  return (next: keyof typeof pages) =>
    rerender(<App page={next} pageProps={{}} />);
}

function pickDays(first: string, last: string) {
  for (const day of [first, last])
    fireEvent.click(
      screen.getAllByRole("button", { name: day })[0] as HTMLElement,
    );
}

const clearDates = () =>
  fireEvent.click(
    screen
      .getByPlaceholderText(/DD\/MM\/YYYY/)
      .parentElement?.querySelector("button") as HTMLElement,
  );

/** Comes back to the app, which makes it refresh what's on screen. */
function returnToApp(date: Date) {
  vi.setSystemTime(date);
  act(() => {
    window.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 20, 12));
  vi.spyOn(console, "log").mockImplementation(() => undefined);

  requested = [];
  downloads.length = 0;
  transactions = [
    expense("Gennaio 5", 10, new Date(2027, 0, 5, 9)),
    expense("Gennaio 11", 7, new Date(2027, 0, 11, 9)),
    expense("Febbraio 1", 3, new Date(2027, 1, 1, 9)),
  ];

  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url, "http://localhost");
    const inputs = JSON.parse(searchParams.get("input") ?? "{}");

    const body = (pathname.split("/").pop()?.split(",") ?? []).map(
      (path, i) => {
        let data: unknown = [];
        if (path === "categories.get") data = [category];
        if (path === "transactions.getRange") {
          const { from, to } = transformer.deserialize<{
            from: string;
            to: string;
          }>(inputs[i]);
          requested.push(`${day(from)} ${day(to)}`);
          data = transactions.filter(
            ({ date }) => date >= new Date(from) && date <= new Date(to),
          );
        }
        return { result: { data: transformer.serialize(data) } };
      },
    );
    return { json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the selected period", () => {
  it("is shared by the pages, and only the new one is requested", async () => {
    const goTo = open("Transazioni");
    await screen.findByText("Gennaio 5");
    expect(inputText()).toBe("01/01/2027 → 31/01/2027");

    pickDays("10", "12");
    // Gennaio 11 was already there, so wait for the other one to go
    await waitFor(() => expect(screen.queryByText("Gennaio 5")).toBeNull());
    await screen.findByText("Gennaio 11");
    expect(requested).toEqual([
      "2027-01-01 2027-01-31",
      "2027-01-10 2027-01-12",
    ]);

    goTo("Grafici");
    await screen.findAllByText(/Uscite: 7\.00/);
    expect(inputText()).toBe("10/01/2027 → 12/01/2027");

    goTo("Export");
    await screen.findByRole("button", { name: /sum of transactions/ });
    expect(inputText()).toBe("10/01/2027 → 12/01/2027");
  });

  it("goes back to the current month when cleared", async () => {
    open("Transazioni");
    await screen.findByText("Gennaio 5");

    pickDays("10", "12");
    await waitFor(() => expect(screen.queryByText("Gennaio 5")).toBeNull());

    clearDates();
    await screen.findByText("Gennaio 5");
    expect(inputText()).toBe("01/01/2027 → 31/01/2027");

    // Nothing to clear this time, but the picker has emptied itself
    clearDates();
    await waitFor(() => expect(inputText()).toBe("01/01/2027 → 31/01/2027"));
    expect(screen.queryByText("Gennaio 5")).not.toBeNull();
  });

  it("follows the current month while the app stays open", async () => {
    open("Transazioni");
    await screen.findByText("Gennaio 5");

    returnToApp(new Date(2027, 1, 2, 9));
    await screen.findByText("Febbraio 1");
    expect(screen.queryByText("Gennaio 5")).toBeNull();
    expect(inputText()).toBe("01/02/2027 → 28/02/2027");
  });

  it("is picked from weeks that start on Monday", async () => {
    open("Transazioni");
    await screen.findByText("Gennaio 5");
    expect(document.body.textContent).toMatch(/LunMarMerGioVenSabDom/);
  });
});

describe("category totals", () => {
  const addElsewhere = () =>
    transactions.push(expense("Gennaio 19", 5, new Date(2027, 0, 19, 9)));

  it("follow the transactions in the charts", async () => {
    open("Grafici");
    await screen.findAllByText(/Uscite: 17\.00/);

    addElsewhere();
    returnToApp(new Date(2027, 0, 20, 13));
    await screen.findAllByText(/Uscite: 22\.00/);
  });

  it("follow the transactions in the exported CSV", async () => {
    open("Export");
    const button = await screen.findByRole("button", {
      name: /sum of transactions/,
    });

    addElsewhere();
    returnToApp(new Date(2027, 0, 20, 13));
    await waitFor(() => {
      fireEvent.click(button);
      expect(downloads.at(-1)).toContain('"Spesa",22');
    });
  });
});
