import type { FC } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transformer } from "@paxol/api/transformer";

import { api } from "~/utils/api";
import BudgetPage from "~/pages/budget";

// Stand-ins for browser features that jsdom lacks
vi.mock("@formkit/auto-animate/react", () => ({
  useAutoAnimate: () => [() => undefined],
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Test" } } }),
}));

vi.hoisted(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

/**
 * The real budget page, forms and tRPC client, on top of a fake network. It
 * covers what `useSaveDialog` can't on its own: the refresh after a mutation,
 * and the ways in and out of a dialog.
 */

const category = { id: "c1", name: "Spesa", type: "out" };
const budget = {
  id: "b1",
  type: "MONTHLY",
  amount: 100,
  categoryId: "c1",
  category,
};

const requests: string[] = [];
let answerAdd: (error?: string) => void;

const App = api.withTRPC(BudgetPage) as FC<{ pageProps: object }>;

const count = (path: string) => requests.filter((r) => r === path).length;

beforeEach(() => {
  requests.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const added = new Promise<object>((resolve) => {
    answerAdd = (error) =>
      resolve(
        error
          ? {
              error: transformer.serialize({
                code: -32600,
                message: error,
                data: { code: "BAD_REQUEST", httpStatus: 400 },
              }),
            }
          : { result: { data: transformer.serialize({ id: "b1" }) } },
      );
  });

  vi.stubGlobal("fetch", async (url: string) => {
    const paths =
      new URL(url, "http://localhost").pathname.split("/").pop()?.split(",") ??
      [];
    requests.push(...paths);

    const body = await Promise.all(
      paths.map((path) => {
        if (path === "budgets.add") return added;
        const data =
          path === "categories.get"
            ? [category]
            : path === "budgets.get"
            ? [budget]
            : [];
        return { result: { data: transformer.serialize(data) } };
      }),
    );
    return { json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Opens the dialog, fills it in and submits it twice, like a double click. */
async function addBudget() {
  render(<App pageProps={{}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Aggiungi" }));

  const form = await waitFor(() => {
    const form = document.querySelector("form");
    if (!form) throw new Error("No form yet");
    return form;
  });
  const amount = form.querySelector("input[type=number]") as HTMLInputElement;
  fireEvent.input(amount, { target: { value: "50" } });

  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(count("budgets.add")).toBe(1));
}

const pressEsc = () =>
  fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

const title = () => screen.queryByText("Aggiungi budget");

describe("adding a budget", () => {
  it("saves once, ignores Esc meanwhile, then closes and refreshes", async () => {
    await addBudget();
    await waitFor(() => expect(count("budgets.get")).toBe(1));

    pressEsc();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(title()).not.toBeNull();

    answerAdd();
    await waitFor(() => expect(title()).toBeNull());
    await waitFor(() => expect(count("budgets.get")).toBe(2));
    expect(count("budgets.add")).toBe(1);
  });

  it("shows why it failed, then lets Esc close it", async () => {
    await addBudget();

    answerAdd("Categoria non trovata");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Categoria non trovata",
    );

    pressEsc();
    await waitFor(() => expect(title()).toBeNull());
  });
});

describe("editing a budget", () => {
  const openWithPencil = () => {
    const card = screen.getByText("Spesa").closest(".shadow-md");
    fireEvent.click(card?.querySelector("button") as HTMLButtonElement);
  };
  const title = () => screen.queryByText("Modifica budget");

  it("opens only the edit dialog, and again after it's dismissed", async () => {
    render(<App pageProps={{}} />);
    await screen.findByText("Spesa");

    openWithPencil();
    await waitFor(() => expect(title()).not.toBeNull());
    expect(screen.queryByText(/Dettagli budget/)).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(title()).toBeNull());

    openWithPencil();
    await waitFor(() => expect(title()).not.toBeNull());
  });
});
