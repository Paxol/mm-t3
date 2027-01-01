import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { NextPage } from "next";
import Head from "next/head";
import { useAtom } from "jotai";
import { TransactionWithJoins } from "@paxol/api/src/types";
import { Budget, Category } from "@paxol/db";

import { api } from "~/utils/api";
import { budgetPeriod } from "~/utils/budgetPeriod";
import { sumUp } from "~/utils/cashFlow";
import { useToday } from "~/utils/useToday";
import { BudgetCard } from "~/components/BudgetCard";
import { AddBudgetDialog } from "~/components/BudgetDialogs/AddBudgetDialog";
import { BudgetDetailsDialog } from "~/components/BudgetDialogs/BudgetDetailsDialog";
import { EditBudgetDialog } from "~/components/BudgetDialogs/EditBudgetDialog";
import { fabAtom } from "~/components/FabContainer";
import { Loader } from "~/components/Loader";
import { PageLayout } from "~/components/PageLayout";

const BudgetPage: NextPage = () => {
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

      <PageLayout name="Budget" protectedPage>
        <Suspense fallback={<Loader className="mt-16" />}>
          <BudgetsPage />
        </Suspense>
      </PageLayout>
    </>
  );
};

export default BudgetPage;

type BudgetWithCategory = Budget & {
  category: Category;
};

const BudgetsPage = () => {
  api.categories.get.useQuery();
  const getQuery = api.budgets.get.useQuery();
  const categoryIds = getQuery.data?.map((b) => b.categoryId);

  const today = useToday();
  const week = budgetPeriod("WEEKLY", today);
  const month = budgetPeriod("MONTHLY", today);

  // The week can start before the month, or end after it
  const txsQuery = api.transactions.getRange.useQuery({
    categories: categoryIds,
    from: week.from < month.from ? week.from : month.from,
    to: week.to > month.to ? week.to : month.to,
  });

  const budgetsWithValues = useMemo(
    () => mapBudgetValues(today, getQuery.data, txsQuery.data),
    [today, getQuery.data, txsQuery.data],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [toEdit, setToEdit] = useState<BudgetWithCategory>();
  const closeEdit = useCallback(() => setEditOpen(false), []);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [toShow, setToShow] = useState<BudgetWithCategory>();

  return (
    <>
      <div className="grid gap-4 grid-cols-1 md:grid-cols-3 lg:grid-cols-4">
        {budgetsWithValues?.map((el) => (
          <BudgetCard
            key={el.id}
            name={el.category.name}
            amount={el.amount}
            type={el.type}
            value={el.value}
            onEditClick={() => {
              setToEdit(el);
              setEditOpen(true);
            }}
            onDetailsClick={() => {
              setToShow(el);
              setDetailsOpen(true);
            }}
          />
        ))}

        <AddBudgetDialog />
      </div>

      <EditBudgetDialog item={toEdit} open={editOpen} onClose={closeEdit} />
      <BudgetDetailsDialog
        item={toShow}
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
      />
    </>
  );
};

const mapBudgetValues = (
  today: string,
  budgets?: BudgetWithCategory[],
  transactions?: TransactionWithJoins[],
) => {
  if (!budgets || !transactions) return;

  const spent = (type: Budget["type"]) =>
    sumUp(transactions, budgetPeriod(type, today)).categories.out;
  const byType = { WEEKLY: spent("WEEKLY"), MONTHLY: spent("MONTHLY") };

  return budgets.map((b) => ({
    ...b,
    value: byType[b.type].find((c) => c.id === b.categoryId)?.value ?? 0,
  }));
};
