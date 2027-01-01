import { TRPCError } from "@trpc/server";
import type { Prisma, PrismaClient, Transaction, Wallet } from "@paxol/db";

/**
 * The ledger: the only code that changes a wallet's balance (`currentValue`).
 * Balances are only ever adjusted by a difference, never recalculated, so a
 * balance that was already wrong stays off by the same amount.
 */

export type WalletInput = Pick<Wallet, "name" | "type" | "initialValue">;

export type TransactionInput = {
  amount: number;
  /** ISO 8601 */
  date: string;
  description: string;
  walletId: string;
} & (
  | { type: "t"; walletToId: string }
  | { type: "i" | "o"; categoryId: string }
);

/** Creates a wallet whose balance is its initial value. */
export function openWallet(
  db: PrismaClient,
  userId: string,
  { name, type, initialValue }: WalletInput,
): Promise<Wallet> {
  return db.wallet.create({
    data: {
      name,
      type,
      initialValue,
      currentValue: initialValue,
      deleted: false,
      userid: userId,
    },
  });
}

/** Records all the transactions, or none if one of them is refused. */
export async function recordTransactions(
  db: PrismaClient,
  userId: string,
  transactions: TransactionInput[],
): Promise<void> {
  const rows = transactions.map(toRow);

  await db.$transaction(async (tx) => {
    await checkReferences(tx, userId, rows);
    await tx.transaction.createMany({
      data: rows.map((row) => ({ ...row, userid: userId })),
    });
    await adjustBalances(tx, rows.flatMap(effects));
  });
}

/** Replaces a transaction, moving its effect to the new amount and wallets. */
export async function changeTransaction(
  db: PrismaClient,
  userId: string,
  id: string,
  transaction: TransactionInput,
): Promise<void> {
  const row = toRow(transaction);

  await db.$transaction(async (tx) => {
    const old = await lockTransaction(tx, userId, id);
    await checkReferences(tx, userId, [row]);
    await tx.transaction.update({ where: { id }, data: row });
    await adjustBalances(tx, [...undo(old), ...effects(row)]);
  });
}

/** Deletes a transaction and undoes its effect. */
export async function removeTransaction(
  db: PrismaClient,
  userId: string,
  id: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const old = await lockTransaction(tx, userId, id);
    await tx.transaction.delete({ where: { id } });
    await adjustBalances(tx, undo(old));
  });
}

type Row = Omit<Transaction, "id" | "userid">;

/** What `effects` needs to know about a stored or new transaction. */
type Movement = Pick<
  Transaction,
  "amount" | "type" | "walletId" | "walletToId"
>;

type Effect = { walletId: string; amount: number };

/**
 * Checks what can be checked without the database, and builds the columns to
 * store. They are listed one by one so that changing the type of a transaction
 * also clears the field that no longer applies.
 */
function toRow(transaction: TransactionInput): Row {
  const { amount, description, type, walletId } = transaction;
  const date = new Date(transaction.date);

  if (!Number.isFinite(amount) || amount <= 0)
    throw refusal("L'importo deve essere maggiore di zero");
  if (Number.isNaN(date.getTime())) throw refusal("La data non è valida");
  if (date.getTime() > Date.now())
    throw refusal("La data non può essere nel futuro");
  if (transaction.type === "t" && transaction.walletToId === walletId)
    throw refusal("Scegli due conti diversi per il trasferimento");

  return {
    amount,
    date,
    description,
    type,
    future: false,
    walletId,
    walletToId: transaction.type === "t" ? transaction.walletToId : null,
    categoryId: transaction.type === "t" ? null : transaction.categoryId,
  };
}

/** Checks that wallets and categories exist, are the user's and fit the type. */
async function checkReferences(
  tx: Prisma.TransactionClient,
  userId: string,
  rows: Row[],
) {
  const walletIds = rows.flatMap((row) => [row.walletId, row.walletToId]);
  const categoryIds = rows.map((row) => row.categoryId);

  const wallets = await tx.wallet.findMany({
    select: { id: true },
    where: { id: { in: uniqueIds(walletIds) }, userid: userId },
  });
  const categories = await tx.category.findMany({
    select: { id: true, type: true },
    where: { id: { in: uniqueIds(categoryIds) }, userid: userId },
  });

  const ownWallets = new Set(wallets.map((wallet) => wallet.id));
  const categoryTypes = new Map(categories.map(({ id, type }) => [id, type]));

  for (const { type, walletId, walletToId, categoryId } of rows) {
    if (!ownWallets.has(walletId)) throw refusal("Conto non trovato");
    if (walletToId !== null && !ownWallets.has(walletToId))
      throw refusal("Conto di destinazione non trovato");

    if (categoryId === null) continue;

    const categoryType = categoryTypes.get(categoryId);
    if (categoryType === undefined) throw refusal("Categoria non trovata");
    if (type === "i" && categoryType !== "in")
      throw refusal("Scegli una categoria di entrata");
    if (type === "o" && categoryType !== "out")
      throw refusal("Scegli una categoria di uscita");
  }
}

/**
 * Reads a transaction and holds it until the database transaction ends, so
 * that two operations on it can't both undo the same old effect.
 */
async function lockTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  const [row] = await tx.$queryRaw<(Movement & { future: boolean })[]>`
    SELECT "amount", "type", "future", "walletId", "walletToId"
    FROM "Transaction"
    WHERE "id" = ${id} AND "userid" = ${userId}
    FOR UPDATE
  `;

  if (!row)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Transazione non trovata",
    });

  return row;
}

/** How a transaction moves the balances of its wallets. */
function effects({ amount, type, walletId, walletToId }: Movement): Effect[] {
  if (type === "i") return [{ walletId, amount }];

  const outgoing = { walletId, amount: -amount };

  // Older versions could leave a walletToId on expenses: it means nothing there
  return type === "t" && walletToId !== null
    ? [outgoing, { walletId: walletToId, amount }]
    : [outgoing];
}

function undo(row: Movement & { future: boolean }): Effect[] {
  // `future` records whether the row was left out of the balance when it was
  // written. The date can't tell: it may have passed since, and nothing counts
  // the row when that happens.
  if (row.future) return [];

  return effects(row).map(({ walletId, amount }) => ({
    walletId,
    amount: -amount,
  }));
}

async function adjustBalances(tx: Prisma.TransactionClient, changes: Effect[]) {
  const differences = new Map<string, number>();
  for (const { walletId, amount } of changes)
    differences.set(walletId, (differences.get(walletId) ?? 0) + amount);

  // Always in the same order, so that opposite transfers can't deadlock
  for (const id of [...differences.keys()].sort()) {
    const difference = differences.get(id);
    if (difference)
      await tx.wallet.update({
        where: { id },
        data: { currentValue: { increment: difference } },
      });
  }
}

function uniqueIds(ids: (string | null)[]) {
  return [...new Set(ids)].filter((id): id is string => id !== null);
}

function refusal(message: string) {
  return new TRPCError({ code: "BAD_REQUEST", message });
}
