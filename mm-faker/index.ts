import confirm from "@inquirer/confirm";
import select from "@inquirer/select";
import { z } from "zod";
import { fake, install, seed } from "zod-schema-faker";
import {
  recordTransactions,
  type TransactionInput,
} from "@paxol/api/src/ledger";
import { PrismaClient } from "@paxol/db";

async function App() {
  const runFaker = await confirm({
    message:
      "Welcome to mm-faker! Are you sure you to generate and save fake data to the database using the following connection string?\n" + process.env.DATABASE_URL,
    default: false,
  });

  if (!runFaker) process.exit(0);

  const prisma = new PrismaClient();

  const users = await prisma.user.findMany({
    select: { id: true, email: true },
  });

  const selectedUserId = await select({
    message: "Select a user",
    choices: users.map((user) => ({
      name: user.email ?? user.id,
      value: user.id,
    })),
  });

  const [inCategories, outCategories, wallets] = await Promise.all([
    prisma.category.findMany({ where: { userid: selectedUserId, type: "in" } }),
    prisma.category.findMany({
      where: { userid: selectedUserId, type: "out" },
    }),
    prisma.wallet.findMany({
      where: { userid: selectedUserId, deleted: false },
    }),
  ]);

  const start = startOfMonth(new Date());
  const end = new Date();

  const txPerDay = 5;
  const totalTx = (end.getDate() - start.getDate()) * txPerDay;

  const fakerSchema = z
    .object({
      amount: z.number().min(0.01).max(130),
      date: z.date().min(start).max(end),
      description: z.string().max(50),
    });

  install();

  seed(totalTx);

  const txs: TransactionInput[] = [];
  for (let i = 0; i < totalTx; i++) {
    const walletId = wallets[Math.floor(Math.random() * wallets.length)]!.id;

    const { date, ...faked } = fake(fakerSchema);
    const common = { ...faked, walletId, date: date.toISOString() };

    const random = Math.random();
    if (random < 0.4) {
      const categoryId = inCategories[Math.floor(Math.random() * inCategories.length)]!.id;
      txs.push({ ...common, type: "i", categoryId });
    } else if (random < 0.8) {
      const categoryId = outCategories[Math.floor(Math.random() * outCategories.length)]!.id;
      txs.push({ ...common, type: "o", categoryId });
    } else {
      const otherWallets = wallets.filter(w => w.id != walletId);
      const walletToId = otherWallets[Math.floor(Math.random() * otherWallets.length)]!.id;
      txs.push({ ...common, type: "t", walletToId });
    }
  }

  console.log(`Generated ${txs.length} transactions, saving to the database...`);

  await recordTransactions(prisma, selectedUserId, txs);

  console.log("Done!");
}

(async () => {
  await App();
})();

// Helper functions

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}
