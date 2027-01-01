import type { FC } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transformer } from "@paxol/api/transformer";

import { api } from "~/utils/api";
import Transazioni from "~/pages/transazioni";

/** The real page and tRPC client, on top of a fake network. */

vi.hoisted(() => {
  // Stand-in for a browser feature that jsdom lacks
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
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

const category = { id: "c1", name: "Spesa", type: "out", atBalance: true };
const wallet = (id: string, name: string, deleted = false) => ({
  id,
  name,
  deleted,
  type: 0,
  currentValue: 0,
});
const banca = wallet("w1", "Banca");
const contanti = wallet("w2", "Contanti");
const titoli = wallet("w3", "Titoli");
const archiviato = wallet("w4", "Vecchio conto", true);

type Wallet = typeof banca;
const row = (id: string, type: string, from: Wallet, to?: Wallet) => ({
  id,
  type,
  description: id,
  amount: 10,
  date: new Date(2027, 0, 5, 9),
  future: false,
  categoryId: type === "t" ? null : category.id,
  category: type === "t" ? null : category,
  walletId: from.id,
  wallet: from,
  walletToId: to?.id ?? null,
  walletTo: to ?? null,
});

const transactions = [
  row("Mercato", "o", banca),
  row("Edicola", "o", contanti),
  row("Prelievo", "t", banca, contanti),
  row("Versamento", "t", contanti, banca),
  row("Investimento", "t", banca, titoli),
  // A transfer turned into an expense by an older version, destination and all
  row("Commissione", "o", banca, contanti),
  row("Vecchia spesa", "o", archiviato),
  row("Chiusura", "t", archiviato, titoli),
];

const answers: Record<string, unknown> = {
  "categories.get": [category],
  "wallets.get": [banca, contanti, titoli],
  "transactions.getRange": transactions,
};

const shown = () =>
  transactions.map(({ id }) => id).filter((id) => screen.queryByText(id));

const toggle = (...names: string[]) => {
  for (const name of names)
    fireEvent.click(screen.getByRole("checkbox", { name }));
};

beforeEach(async () => {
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

  const App = api.withTRPC((() => (
    <Provider>
      <Transazioni />
    </Provider>
  )) as FC) as FC<{ pageProps: object }>;
  const { container } = render(<App pageProps={{}} />);

  await screen.findByText("Mercato");
  fireEvent.click(container.querySelector("button.flex-none") as HTMLElement);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the wallet filter", () => {
  it("shows a single wallet with the transfers from and to it", () => {
    toggle("Tutti i conti", "Contanti");
    expect(shown()).toEqual(["Edicola", "Prelievo", "Versamento"]);
  });

  it("hides a transfer only when both its wallets are unticked", () => {
    toggle("Titoli");
    expect(shown()).toContain("Investimento");

    toggle("Banca");
    expect(shown()).toEqual(["Edicola", "Prelievo", "Versamento"]);
  });

  it("leaves out archived wallets, but not their transfers with a ticked one", () => {
    expect(shown()).toEqual(transactions.map(({ id }) => id));

    toggle("Banca");
    expect(shown()).not.toContain("Vecchia spesa");
    expect(shown()).toContain("Chiusura");

    toggle("Titoli");
    expect(shown()).not.toContain("Chiusura");
  });

  it("shows nothing without wallets", () => {
    toggle("Tutti i conti");
    expect(shown()).toEqual([]);
  });

  it("leaves out the transfers when they are unticked", () => {
    toggle("Tutti i conti", "Contanti", "Tutti i trasferimenti");
    expect(shown()).toEqual(["Edicola"]);
  });
});

describe("the text filter", () => {
  const search = (value: string) =>
    fireEvent.change(screen.getByPlaceholderText("Cerca nel contenuto"), {
      target: { value },
    });

  it("finds a transfer by either wallet", () => {
    search("titoli");
    expect(shown()).toEqual(["Investimento", "Chiusura"]);
  });

  it("doesn't take a missing category for text", () => {
    search("undefined");
    expect(shown()).toEqual([]);
  });
});
