import { Suspense, useMemo } from "react";
import Head from "next/head";
import { download, generateCsv, mkConfig } from "export-to-csv";

import { api } from "~/utils/api";
import {
  CategoryWithTransactions,
  groupTransacionsByCategory,
} from "~/utils/groupTransacionsByCategory";
import { Button } from "~/components/Button";
import { Card } from "~/components/Card";
import { Loader } from "~/components/Loader";
import { PageLayout } from "~/components/PageLayout";
import { PeriodPicker, usePeriod } from "~/components/Period";

export default function Export() {
  return (
    <>
      <Head>
        <title>Export - UMoney - Traccia le tue finanze</title>
        <meta name="description" content="UMoney - Traccia le tue finanze" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <PageLayout name="Export" protectedPage>
        <Card className="p-4 mb-4">
          <PeriodPicker />
        </Card>

        <Suspense fallback={<Loader className="mt-16" />}>
          <ExportContent />
        </Suspense>
      </PageLayout>
    </>
  );
}

function ExportContent() {
  const { from, to } = usePeriod();

  const [{ data: transactions }, { data: categories }] = api.useQueries((t) => [
    t.transactions.getRange({ from, to }),
    t.categories.get(),
  ]);

  const transactionByCategory = useMemo(
    () => groupTransacionsByCategory(transactions, categories),
    [transactions, categories],
  );

  if (!transactions || !categories) return null;

  return (
    <>
      <Button
        onClick={() => {
          generateFullTransactionsCsv(transactionByCategory.out);
        }}
      >
        Export CSV with all transactions grouped by category
      </Button>
      <Button
        onClick={() => {
          generateTotalsByCategoryCsv(transactionByCategory.out);
        }}
      >
        Export CSV with the sum of transactions grouped by category
      </Button>
    </>
  );
}

function generateFullTransactionsCsv(categories: CategoryWithTransactions[]) {
  const toExport = categories.flatMap((category) =>
    category.transactions.map((tx) => ({
      ...tx,
      categoryId: category.id,
      categoryName: category.name,
    })),
  );

  downloadCsv(toExport);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function downloadCsv(toExport: any) {
  const csvConfig = mkConfig({ useKeysAsHeaders: true });
  const csv = generateCsv(csvConfig)(toExport);
  download(csvConfig)(csv);
}

function generateTotalsByCategoryCsv(categories: CategoryWithTransactions[]) {
  const toExport = categories.map((c) => ({
    id: c.id,
    name: c.name,
    value: c.value,
  }));

  downloadCsv(toExport);
}
