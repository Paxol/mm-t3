import { Suspense, useEffect, useMemo } from "react";
import { NextPage } from "next";
import Head from "next/head";
import { useAtom } from "jotai";

import { api } from "~/utils/api";
import { groupTransacionsByCategory } from "~/utils/groupTransacionsByCategory";
import { Card } from "~/components/Card";
import { fabAtom } from "~/components/FabContainer";
import { SavingRate } from "~/components/Graphs/SavingRate";
import { Loader } from "~/components/Loader";
import { PageLayout } from "~/components/PageLayout";
import { PeriodPicker, usePeriod } from "~/components/Period";
import { FlowCard } from "../components/Graphs/FlowCard";
// import { MonthOverMonthComparison } from "../components/Graphs/MonthOverMonthComparison";
import { TransactionsPerCategoryCard } from "../components/Graphs/TransactionsPerCategoryCard";

const Grafici: NextPage = () => {
  const [fab, setFab] = useAtom(fabAtom);

  useEffect(() => {
    if (fab.type !== "none") setFab({ type: "none" });
  });

  return (
    <>
      <Head>
        <title>UMoney - Traccia le tue finanze</title>
        <meta name="description" content="UMoney - Traccia le tue finanze" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <PageLayout name="Grafici" protectedPage>
        <Card className="p-4 mb-4">
          <PeriodPicker />
        </Card>

        <Suspense fallback={<Loader className="mt-16" />}>
          <GraphsCard />
        </Suspense>
      </PageLayout>
    </>
  );
};

export default Grafici;

const GraphsCard = () => {
  const { from, to } = usePeriod();

  const [{ data: transactions }, { data: categories }] = api.useQueries((t) => [
    t.transactions.getRange({ from, to }),
    t.categories.get(),
  ]);

  const transactionByCategory = useMemo(
    () => groupTransacionsByCategory(transactions, categories),
    [transactions, categories],
  );

  if (!categories) return null;

  return (
    <div className="flex flex-col space-y-4">
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="lg:flex-grow">
          <TransactionsPerCategoryCard
            transactionByCategory={transactionByCategory}
          />
        </div>
        <div className="hidden lg:flex flex-col gap-4">
          <SavingRate transactionByCategory={transactionByCategory} />
          <FlowCard
            className="hidden lg:flex min-h-[25rem] min-w-[25rem]"
            transactions={transactions}
            from={from}
            to={to}
          />
        </div>
      </div>

      <div className="flex flex-col-reverse md:flex-row lg:hidden gap-4">
        <div className="flex-1">
          <FlowCard
            className="flex min-h-[25rem]"
            transactions={transactions}
            from={from}
            to={to}
          />
        </div>
        <div>
          <SavingRate transactionByCategory={transactionByCategory} />
        </div>
      </div>

      {/* <div className="flex flex-col gap-4">
        <MonthOverMonthComparison categories={categories} />
      </div> */}
    </div>
  );
};
