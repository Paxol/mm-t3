import { TRPCError } from "@trpc/server";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { PrismaClient, type Prisma } from "@paxol/db";

import {
  changeTransaction,
  openWallet,
  recordTransactions,
  removeTransaction,
  type TransactionInput,
} from "../src/ledger";

const db = new PrismaClient({
  datasources: { db: { url: inject("databaseUrl") } },
});

afterAll(() => db.$disconnect());

const PAST = "2024-03-10T12:00:00.000Z";
const inOneHour = () => new Date(Date.now() + 3_600_000).toISOString();

/** A user with two categories and three wallets, each starting at 1000. */
async function createUser() {
  const { id } = await db.user.create({ data: {} });
  const category = (type: "in" | "out") =>
    db.category.create({
      data: { name: type, type, color: "#000000", userid: id },
    });
  const wallet = (name: string) =>
    openWallet(db, id, { name, type: 0, initialValue: 1000 });

  return {
    id,
    income: (await category("in")).id,
    expense: (await category("out")).id,
    a: (await wallet("A")).id,
    b: (await wallet("B")).id,
    c: (await wallet("C")).id,
  };
}

// Every test gets its own users, so tests never see each other's data
let user: Awaited<ReturnType<typeof createUser>>;
let stranger: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  [user, stranger] = await Promise.all([createUser(), createUser()]);
});

type Overrides = Partial<{
  amount: number;
  date: string;
  description: string;
  walletId: string;
  walletToId: string;
  categoryId: string;
}>;

const base = () => ({
  amount: 100,
  date: PAST,
  description: "test",
  walletId: user.a,
});

const income = (overrides: Overrides = {}): TransactionInput => ({
  ...base(),
  type: "i",
  categoryId: user.income,
  ...overrides,
});

const expense = (overrides: Overrides = {}): TransactionInput => ({
  ...base(),
  type: "o",
  categoryId: user.expense,
  ...overrides,
});

const transfer = (overrides: Overrides = {}): TransactionInput => ({
  ...base(),
  type: "t",
  walletToId: user.b,
  ...overrides,
});

const rows = (userId = user.id) =>
  db.transaction.findMany({
    where: { userid: userId },
    orderBy: { id: "asc" },
  });

async function onlyRow() {
  const all = await rows();
  expect(all).toHaveLength(1);
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return all[0]!;
}

async function balances() {
  const wallets = await db.wallet.findMany({
    where: { userid: user.id },
    orderBy: { name: "asc" },
  });
  return wallets.map((wallet) => wallet.currentValue);
}

/** Records one transaction and returns its id. */
async function record(transaction: TransactionInput) {
  await recordTransactions(db, user.id, [transaction]);
  return (await onlyRow()).id;
}

/** Puts a row straight into the database, as older versions left it there. */
async function insertRow(
  data: Partial<Prisma.TransactionUncheckedCreateInput>,
) {
  const row = await db.transaction.create({
    data: { ...base(), type: "o", userid: user.id, ...data },
  });
  return row.id;
}

/** Everything a refused operation must leave alone. */
const snapshot = async () => ({
  wallets: await db.wallet.findMany({
    where: { userid: { in: [user.id, stranger.id] } },
    orderBy: { id: "asc" },
  }),
  rows: [await rows(), await rows(stranger.id)],
});

async function expectRefusal(operation: Promise<unknown>, message: string) {
  const error = await operation.then(
    () => "accepted",
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(TRPCError);
  expect(["BAD_REQUEST", "NOT_FOUND"]).toContain((error as TRPCError).code);
  expect((error as TRPCError).message).toBe(message);
}

describe("openWallet", () => {
  it("starts the balance at the initial value and returns the wallet", async () => {
    const wallet = await openWallet(db, user.id, {
      name: "Contanti",
      type: 1,
      initialValue: 12.5,
    });

    expect(wallet).toMatchObject({
      name: "Contanti",
      type: 1,
      initialValue: 12.5,
      currentValue: 12.5,
      deleted: false,
      userid: user.id,
    });
    expect(
      await db.wallet.findUniqueOrThrow({ where: { id: wallet.id } }),
    ).toEqual(wallet);
  });
});

describe("recordTransactions", () => {
  it("adds an income to the balance", async () => {
    await record(income());

    expect(await balances()).toEqual([1100, 1000, 1000]);
    expect(await onlyRow()).toMatchObject({
      amount: 100,
      date: new Date(PAST),
      description: "test",
      type: "i",
      future: false,
      categoryId: user.income,
      walletId: user.a,
      walletToId: null,
      userid: user.id,
    });
  });

  it("takes an expense from the balance", async () => {
    await record(expense());

    expect(await balances()).toEqual([900, 1000, 1000]);
    expect(await onlyRow()).toMatchObject({
      type: "o",
      future: false,
      categoryId: user.expense,
      walletId: user.a,
      walletToId: null,
    });
  });

  it("moves a transfer from one balance to the other", async () => {
    await record(transfer());

    expect(await balances()).toEqual([900, 1100, 1000]);
    expect(await onlyRow()).toMatchObject({
      type: "t",
      future: false,
      categoryId: null,
      walletId: user.a,
      walletToId: user.b,
    });
  });

  it("stores only the fields that belong to the type", async () => {
    await recordTransactions(db, user.id, [
      income({ walletToId: user.b }),
      transfer({ categoryId: user.expense }),
    ]);

    const stored = await rows();
    expect(stored.find((row) => row.type === "i")?.walletToId).toBeNull();
    expect(stored.find((row) => row.type === "t")?.categoryId).toBeNull();
    expect(await balances()).toEqual([1000, 1100, 1000]);
  });

  it("records several transactions at once", async () => {
    await recordTransactions(db, user.id, [
      income({ amount: 50 }),
      expense({ amount: 20, walletId: user.b }),
      transfer({ amount: 5, walletToId: user.c }),
    ]);

    expect(await rows()).toHaveLength(3);
    expect(await balances()).toEqual([1045, 980, 1005]);
  });

  it("records several hundred transactions at once", async () => {
    const group = [
      income({ amount: 3 }),
      expense({ amount: 1 }),
      transfer({ amount: 1, walletToId: user.c }),
    ];
    await recordTransactions(
      db,
      user.id,
      Array.from({ length: 300 }, () => group).flat(),
    );

    expect(await rows()).toHaveLength(900);
    expect(await balances()).toEqual([1300, 1000, 1300]);
  });

  it("accepts an empty list", async () => {
    await recordTransactions(db, user.id, []);

    expect(await rows()).toEqual([]);
    expect(await balances()).toEqual([1000, 1000, 1000]);
  });

  it("still accepts transactions on an archived wallet", async () => {
    await db.wallet.update({ where: { id: user.a }, data: { deleted: true } });

    await record(expense());

    expect(await balances()).toEqual([900, 1000, 1000]);
  });
});

describe("changeTransaction", () => {
  const types = { i: income, o: expense, t: transfer };
  const balancesAfter30 = {
    i: [1030, 1000, 1000],
    o: [970, 1000, 1000],
    t: [970, 1030, 1000],
  };
  const names = { i: "income", o: "expense", t: "transfer" };
  const all = ["i", "o", "t"] as const;

  for (const from of all)
    for (const to of all)
      it(`changes ${names[from]} of 100 to ${names[to]} of 30`, async () => {
        const id = await record(types[from]());

        await changeTransaction(db, user.id, id, types[to]({ amount: 30 }));

        expect(await balances()).toEqual(balancesAfter30[to]);
        expect(await onlyRow()).toMatchObject({
          id,
          amount: 30,
          type: to,
          future: false,
          categoryId: { i: user.income, o: user.expense, t: null }[to],
          walletId: user.a,
          walletToId: to === "t" ? user.b : null,
        });
      });

  it("moves income and expenses to another wallet", async () => {
    const id = await record(expense());

    await changeTransaction(db, user.id, id, expense({ walletId: user.c }));
    expect(await balances()).toEqual([1000, 1000, 900]);

    await changeTransaction(db, user.id, id, income({ walletId: user.b }));
    expect(await balances()).toEqual([1000, 1100, 1000]);
  });

  it("moves either end of a transfer", async () => {
    const id = await record(transfer());

    await changeTransaction(db, user.id, id, transfer({ walletToId: user.c }));
    expect(await balances()).toEqual([900, 1000, 1100]);

    await changeTransaction(
      db,
      user.id,
      id,
      transfer({ walletId: user.b, walletToId: user.c }),
    );
    expect(await balances()).toEqual([1000, 900, 1100]);

    await changeTransaction(
      db,
      user.id,
      id,
      transfer({ walletId: user.c, walletToId: user.b }),
    );
    expect(await balances()).toEqual([1000, 1100, 900]);
  });

  it("leaves the balance alone when only the details change", async () => {
    const id = await record(expense());
    const date = "2023-01-02T03:04:05.000Z";

    await changeTransaction(
      db,
      user.id,
      id,
      expense({ date, description: "altro" }),
    );

    expect(await balances()).toEqual([900, 1000, 1000]);
    expect(await onlyRow()).toMatchObject({
      date: new Date(date),
      description: "altro",
    });
  });
});

describe("removeTransaction", () => {
  it.each([
    ["income", () => income()],
    ["expense", () => expense()],
    ["transfer", () => transfer()],
  ])("undoes the effect: %s", async (_, transaction) => {
    const id = await record(transaction());

    await removeTransaction(db, user.id, id);

    expect(await rows()).toEqual([]);
    expect(await balances()).toEqual([1000, 1000, 1000]);
  });
});

describe("refusals", () => {
  const INVALID_AMOUNT = "L'importo deve essere maggiore di zero";
  const WALLET_NOT_FOUND = "Conto non trovato";
  const DESTINATION_NOT_FOUND = "Conto di destinazione non trovato";
  const CATEGORY_NOT_FOUND = "Categoria non trovata";

  const invalid: [string, () => TransactionInput, string][] = [
    ["a zero amount", () => expense({ amount: 0 }), INVALID_AMOUNT],
    ["a negative amount", () => expense({ amount: -5 }), INVALID_AMOUNT],
    ["a NaN amount", () => expense({ amount: NaN }), INVALID_AMOUNT],
    ["an infinite amount", () => expense({ amount: Infinity }), INVALID_AMOUNT],
    [
      "a future date",
      () => expense({ date: inOneHour() }),
      "La data non può essere nel futuro",
    ],
    [
      "a date that doesn't exist",
      () => expense({ date: "2024-13-45T12:00:00Z" }),
      "La data non è valida",
    ],
    [
      "a transfer to the same wallet",
      () => transfer({ walletToId: user.a }),
      "Scegli due conti diversi per il trasferimento",
    ],
    [
      "a missing wallet",
      () => expense({ walletId: "missing" }),
      WALLET_NOT_FOUND,
    ],
    [
      "another user's wallet",
      () => expense({ walletId: stranger.a }),
      WALLET_NOT_FOUND,
    ],
    [
      "a missing destination wallet",
      () => transfer({ walletToId: "missing" }),
      DESTINATION_NOT_FOUND,
    ],
    [
      "another user's destination wallet",
      () => transfer({ walletToId: stranger.a }),
      DESTINATION_NOT_FOUND,
    ],
    [
      "a missing category",
      () => expense({ categoryId: "missing" }),
      CATEGORY_NOT_FOUND,
    ],
    [
      "another user's category",
      () => expense({ categoryId: stranger.expense }),
      CATEGORY_NOT_FOUND,
    ],
    [
      "an income with an expense category",
      () => income({ categoryId: user.expense }),
      "Scegli una categoria di entrata",
    ],
    [
      "an expense with an income category",
      () => expense({ categoryId: user.income }),
      "Scegli una categoria di uscita",
    ],
  ];

  describe.each(invalid)("%s", (_, transaction, message) => {
    it("is refused on create", async () => {
      const before = await snapshot();

      await expectRefusal(
        recordTransactions(db, user.id, [transaction()]),
        message,
      );

      expect(await snapshot()).toEqual(before);
    });

    it("rejects the whole list on bulk create", async () => {
      const before = await snapshot();

      await expectRefusal(
        recordTransactions(db, user.id, [income(), transaction(), transfer()]),
        message,
      );

      expect(await snapshot()).toEqual(before);
    });

    it("is refused on edit", async () => {
      const id = await record(transfer({ amount: 70 }));
      const before = await snapshot();

      await expectRefusal(
        changeTransaction(db, user.id, id, transaction()),
        message,
      );

      expect(await snapshot()).toEqual(before);
    });
  });

  describe.each([
    ["a missing transaction", async () => "missing"],
    [
      "another user's transaction",
      async () => {
        await recordTransactions(db, stranger.id, [
          income({ walletId: stranger.a, categoryId: stranger.income }),
        ]);
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        return (await rows(stranger.id))[0]!.id;
      },
    ],
  ])("%s", (_, createId) => {
    it("can't be changed", async () => {
      const id = await createId();
      const before = await snapshot();

      await expectRefusal(
        changeTransaction(db, user.id, id, expense()),
        "Transazione non trovata",
      );

      expect(await snapshot()).toEqual(before);
    });

    it("can't be removed", async () => {
      const id = await createId();
      const before = await snapshot();

      await expectRefusal(
        removeTransaction(db, user.id, id),
        "Transazione non trovata",
      );

      expect(await snapshot()).toEqual(before);
    });
  });
});

describe("rows left behind by earlier versions", () => {
  it("removes a transfer that was edited into an expense", async () => {
    const id = await record(transfer());
    await changeTransaction(db, user.id, id, expense());

    await removeTransaction(db, user.id, id);

    expect(await balances()).toEqual([1000, 1000, 1000]);
  });

  it("ignores a leftover destination wallet when removing an expense", async () => {
    const id = await insertRow({
      type: "o",
      categoryId: user.expense,
      walletToId: user.b,
    });

    await removeTransaction(db, user.id, id);

    expect(await balances()).toEqual([1100, 1000, 1000]);
  });

  it("ignores and clears a leftover destination wallet when changing an expense", async () => {
    const id = await insertRow({
      type: "o",
      categoryId: user.expense,
      walletToId: user.b,
    });

    await changeTransaction(db, user.id, id, expense({ amount: 30 }));

    expect(await balances()).toEqual([1070, 1000, 1000]);
    expect((await onlyRow()).walletToId).toBeNull();
  });

  it.each([
    ["has passed", () => PAST],
    ["is still to come", inOneHour],
  ])(
    "removes a future row whose date %s without touching the balance",
    async (_, date) => {
      const id = await insertRow({
        categoryId: user.expense,
        date: date(),
        future: true,
      });

      await removeTransaction(db, user.id, id);

      expect(await rows()).toEqual([]);
      expect(await balances()).toEqual([1000, 1000, 1000]);
    },
  );

  it("counts a future row for the first time when it is changed", async () => {
    const id = await insertRow({ categoryId: user.expense, future: true });

    await changeTransaction(db, user.id, id, expense({ amount: 30 }));

    expect(await balances()).toEqual([970, 1000, 1000]);
    expect((await onlyRow()).future).toBe(false);
  });

  it("keeps the balance when a transfer to the same wallet is attempted", async () => {
    await recordTransactions(db, user.id, [
      transfer({ walletToId: user.a }),
    ]).catch(() => undefined);

    expect(await balances()).toEqual([1000, 1000, 1000]);
  });

  it("keeps the drift of a balance that was already wrong", async () => {
    await db.wallet.update({
      where: { id: user.a },
      data: { currentValue: 1234 },
    });

    const id = await record(expense());
    expect(await balances()).toEqual([1134, 1000, 1000]);

    await changeTransaction(db, user.id, id, expense({ amount: 50 }));
    expect(await balances()).toEqual([1184, 1000, 1000]);

    await removeTransaction(db, user.id, id);
    expect(await balances()).toEqual([1234, 1000, 1000]);
  });
});

describe("simultaneous operations", () => {
  const times = <T>(count: number, run: (index: number) => T) =>
    Array.from({ length: count }, (_, index) => run(index));

  it("counts every one of 20 simultaneous expenses", async () => {
    await Promise.all(
      times(20, () =>
        recordTransactions(db, user.id, [expense({ amount: 1 })]),
      ),
    );

    expect(await rows()).toHaveLength(20);
    expect(await balances()).toEqual([980, 1000, 1000]);
  });

  it("applies simultaneous edits of one transaction one after the other", async () => {
    const id = await record(expense());

    await Promise.all(
      times(10, (index) =>
        changeTransaction(db, user.id, id, expense({ amount: index + 1 })),
      ),
    );

    const { amount } = await onlyRow();
    expect(await balances()).toEqual([1000 - amount, 1000, 1000]);
  });

  it("undoes a transaction once when an edit races its removal", async () => {
    for (let round = 0; round < 10; round++) {
      const id = await record(expense());
      const edit = () =>
        changeTransaction(db, user.id, id, expense({ amount: 30 }));
      const remove = () => removeTransaction(db, user.id, id);

      // Alternate who starts, so both orders get a chance to win
      const [first, second] = round % 2 ? [edit, remove] : [remove, edit];
      const results = await Promise.allSettled([first(), second()]);

      const [edited, removed] = round % 2 ? results : [...results].reverse();
      expect(removed?.status).toBe("fulfilled");
      if (edited?.status === "rejected")
        expect(edited.reason).toMatchObject({
          code: "NOT_FOUND",
          message: "Transazione non trovata",
        });

      expect(await rows()).toEqual([]);
      expect(await balances()).toEqual([1000, 1000, 1000]);
    }
  });

  it("removes a transaction only once", async () => {
    const id = await record(expense());

    const results = await Promise.allSettled(
      times(5, () => removeTransaction(db, user.id, id)),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await balances()).toEqual([1000, 1000, 1000]);
  });

  it("completes opposite transfers without a deadlock", async () => {
    await Promise.all(
      times(40, (index) =>
        recordTransactions(db, user.id, [
          index % 2
            ? transfer({ amount: 2 })
            : transfer({ amount: 1, walletId: user.b, walletToId: user.a }),
        ]),
      ),
    );

    expect(await rows()).toHaveLength(40);
    expect(await balances()).toEqual([980, 1020, 1000]);
  });
});
