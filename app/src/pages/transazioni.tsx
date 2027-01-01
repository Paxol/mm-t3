import { FC, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { NextPage } from "next";
import Head from "next/head";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import dayjs from "dayjs";
import { atom, useAtom, useAtomValue } from "jotai";
import { BsFilter } from "react-icons/bs";
import {
  RiArrowLeftDownLine,
  RiArrowLeftRightLine,
  RiArrowRightUpLine,
} from "react-icons/ri";
import { TransactionWithJoins } from "@paxol/api/src/types";
import { Category } from "@paxol/db";

import { api } from "~/utils/api";
import { sumUp } from "~/utils/cashFlow";
import { Card } from "~/components/Card";
import { Checkbox } from "~/components/Checkbox";
import { fabAtom } from "~/components/FabContainer";
import { Input } from "~/components/Input";
import { Loader } from "~/components/Loader";
import { PageLayout } from "~/components/PageLayout";
import { PeriodPicker, usePeriod } from "~/components/Period";
import { Transaction } from "~/components/Transaction";
import { ImportTransactionsDialog } from "~/components/TransactionDialogs/ImportTransactionsDialog";
import {
  TransactionDialogContainer,
  dialogActionAtom,
  dialogOpenAtom,
} from "~/components/TransactionDialogs/TransactionDialogContainer";
import { cn } from "~/lib/utils";

function getDailyTransactionsArray(
  transactions?: TransactionWithJoins[],
): [string, TransactionWithJoins[]][] | null {
  if (!transactions || transactions.length === 0) return null;

  const map = new Map<string, TransactionWithJoins[]>();

  transactions.forEach((t) => {
    const dateString = dayjs(t.date).format("YYYY-MM-DD");

    if (map.has(dateString)) map.get(dateString)?.push(t);
    else map.set(dateString, [t]);
  });

  return [...map].sort(([a], [b]) => (b > a ? 1 : -1));
}

/** A transfer belongs to both its wallets, so one of them is enough to show it. */
function touchesShownWallet(t: TransactionWithJoins, hidden: Set<string>) {
  // An empty set hides every wallet
  if (hidden.size === 0) return false;

  // Older versions could leave a walletTo on expenses: it means nothing there
  const wallets = t.type === "t" ? [t.wallet, t.walletTo] : [t.wallet];

  // Archived wallets have no checkbox, so they are never among the chosen ones
  return wallets.some((w) => w?.deleted === false && !hidden.has(w.id));
}

function applyFilters(
  txs: TransactionWithJoins[] | undefined,
  filters: Filters,
) {
  return txs?.filter((t) => {
    if (filters.wallets && !touchesShownWallet(t, filters.wallets))
      return false;

    if (t.type === "t" && filters.transfer !== undefined) return false;
    if (
      t.type === "i" &&
      t.categoryId &&
      filters.categoriesIn &&
      (filters.categoriesIn.has(t.categoryId) || filters.categoriesIn.size == 0)
    )
      return false;
    if (
      t.type === "o" &&
      t.categoryId &&
      filters.categoriesOut &&
      (filters.categoriesOut.has(t.categoryId) ||
        filters.categoriesOut.size == 0)
    )
      return false;

    if (filters.text != "") {
      const txt = `${t.description} ${t.amount} ${t.wallet?.name ?? ""}  ${
        t.walletTo?.name ?? ""
      } ${t.category?.name ?? ""}`.toLocaleLowerCase();
      if (!txt.includes(filters.text.toLocaleLowerCase())) return false;
    }

    return true;
  });
}

const Transactions: NextPage = () => (
  <>
    <Head>
      <title>UMoney - Traccia le tue finanze</title>
      <meta name="description" content="UMoney - Traccia le tue finanze" />
      <link rel="icon" href="/favicon.ico" />
    </Head>

    <PageLayout name="Transazioni" protectedPage>
      <TransactionDialogContainer />

      <Filters />

      <Suspense fallback={<Loader className="mt-16" />}>
        <TransactionsPage />
      </Suspense>
    </PageLayout>
  </>
);

export default Transactions;

function mostFrequentCategories(
  txs: TransactionWithJoins[] | undefined,
): [Category | undefined, Category | undefined] {
  if (!txs) return [undefined, undefined];

  const frequencyMaps = {
    i: new Map<string, [Category, number]>(),
    o: new Map<string, [Category, number]>(),
  };

  for (let i = 0; i < txs.length; i++) {
    const tx = txs[i];

    if (!tx || !tx.category || (tx.type !== "i" && tx.type !== "o")) continue;

    const frequency = frequencyMaps[tx.type].get(tx.category.id)?.[1];
    frequencyMaps[tx.type].set(tx.category.id, [
      tx.category,
      frequency ? frequency + 1 : 1,
    ]);
  }

  const topIn = [...frequencyMaps.i.entries()].sort(
    ([, a], [, b]) => b[1] - a[1],
  )[0]?.[1][0];
  const topOut = [...frequencyMaps.o.entries()].sort(
    ([, a], [, b]) => b[1] - a[1],
  )[0]?.[1][0];

  return [topIn, topOut];
}

const TransactionsPage = () => {
  const { from, to } = usePeriod();
  const filters = useAtomValue(filtersAtom);

  const [, setFab] = useAtom(fabAtom);
  const [, setDialogData] = useAtom(dialogActionAtom);

  const [transactionsQuery, categoriesQuery, walletsQuery] = api.useQueries(
    (t) => [
      t.transactions.getRange({ from, to }),
      t.categories.get(),
      t.wallets.get(),
    ],
  );

  const [isImportOpen, setIsImportOpen] = useState(false);

  const [topIn, topOut] = useMemo(
    () => mostFrequentCategories(transactionsQuery.data),
    [transactionsQuery.data],
  );

  useEffect(() => {
    const fabs = [
      {
        text: "Transazione generica",
        color: "rgb(28, 25, 23)",
        icon: (
          <RiArrowLeftRightLine
            className="text-stone-400"
            style={{ width: "1.25em", height: "1.25em" }}
          />
        ),
        onClick: () => setDialogData(["open", { type: "AddTransaction" }]),
      },
    ];

    if (topIn)
      fabs.push({
        text: topIn.name,
        color: "rgb(6, 78, 59)",
        icon: (
          <RiArrowLeftDownLine
            className="text-emerald-400"
            style={{ width: "1.25em", height: "1.25em" }}
          />
        ),
        onClick: () =>
          setDialogData([
            "open",
            {
              type: "AddTransaction",
              transaction: { type: "i", categoryId: topIn.id },
            },
          ]),
      });

    if (topOut)
      fabs.push({
        text: topOut.name,
        color: "rgb(127, 29, 29)",
        icon: (
          <RiArrowRightUpLine
            className="text-red-400"
            style={{ width: "1.25em", height: "1.25em" }}
          />
        ),
        onClick: () =>
          setDialogData([
            "open",
            {
              type: "AddTransaction",
              transaction: { type: "o", categoryId: topOut.id },
            },
          ]),
      });

    fabs.push({
      text: "Importa da Excel",
      color: "rgb(37, 99, 235)",
      icon: (
        <RiArrowLeftRightLine
          className="text-blue-300"
          style={{ width: "1.25em", height: "1.25em" }}
        />
      ),
      onClick: () => setIsImportOpen(true),
    });

    setFab({
      type: "withMenu",
      actions: fabs,
    });
  }, [topIn, topOut, setDialogData, setFab, setIsImportOpen]);

  const dailyTransactions = useMemo(
    () =>
      getDailyTransactionsArray(applyFilters(transactionsQuery.data, filters)),
    [transactionsQuery.data, filters],
  );

  const wallets = walletsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];

  return (
    <>
      <Card className="px-0 py-1">
        {dailyTransactions?.map(([date, t]) => (
          <DailyTransactions key={date} date={date} transactions={t} />
        )) ?? <span className="text-center">Nessuna transazione trovata</span>}
      </Card>

      {wallets.length > 0 && categories.length > 0 && (
        <ImportTransactionsDialog
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
          wallets={wallets}
          categories={categories}
        />
      )}
    </>
  );
};

const DailyTransactions: FC<{
  date: string;
  transactions: TransactionWithJoins[];
}> = ({ date, transactions }) => {
  const [collapseRef] = useAutoAnimate();

  const [, setDialogOpen] = useAtom(dialogOpenAtom);
  const [, setDialogData] = useAtom(dialogActionAtom);

  const [open, setOpen] = useState(true);

  const { net } = useMemo(() => sumUp(transactions), [transactions]);

  const handleTxClick = useCallback(
    (t: TransactionWithJoins) => {
      setDialogData([
        "open",
        {
          type: "EditTransaction",
          transaction: t,
        },
      ]);
      setDialogOpen(true);
    },
    [setDialogData, setDialogOpen],
  );

  const handleTxTrashClick = useCallback(
    (t: TransactionWithJoins) => {
      setDialogData([
        "open",
        {
          type: "DeleteTransaction",

          id: t.id,
          amount: t.amount,
          description: t.description,
        },
      ]);
      setDialogOpen(true);
    },
    [setDialogData, setDialogOpen],
  );

  return (
    <div
      className={cn(
        "flex flex-col border-b dark:border-gray-700 last:border-0 overflow-hidden cursor-pointer",
        !open ? "pb-2" : "",
      )}
      onClick={() => setOpen(!open)}
    >
      <div
        className={cn(
          "flex flex-row justify-between items-center pt-3 pb-1 px-4",
        )}
      >
        <p>{date.split("-").reverse().join("/")}</p>
        <p>∑ {net.toFixed(2)}</p>
      </div>

      <div
        ref={collapseRef}
        className={cn("flex flex-col gap-1 cursor-auto", open ? "pb-1" : "")}
        onClick={(e) => e.stopPropagation()}
      >
        {open &&
          transactions.map((t) => (
            <Transaction
              key={t.id}
              className="px-4"
              element={t}
              onElementClick={handleTxClick}
              onTrashClick={handleTxTrashClick}
              showTrash
            />
          ))}
      </div>
    </div>
  );
};

type Unchecked = {
  wallets: Set<string> | undefined;
  categoriesIn: Set<string> | undefined;
  categoriesOut: Set<string> | undefined;
  transfer: Set<string> | undefined;
};

type Filters = {
  text: string;
} & Unchecked;

const filtersAtom = atom<Filters>({
  text: "",

  wallets: undefined,
  categoriesIn: undefined,
  categoriesOut: undefined,
  transfer: undefined,
});

const Filters = () => {
  const [showAll, setShowAll] = useState(false);

  const [ref] = useAutoAnimate();

  return (
    <Card className="p-4 mb-4">
      <div className="flex space-x-4">
        <div className="flex-1">
          <PeriodPicker />
        </div>
        <button className="flex-none" onClick={() => setShowAll(!showAll)}>
          <BsFilter className="text-foreground w-5 h-5" />
        </button>
      </div>

      <div ref={ref}>{showAll && <AdvancedFilters />}</div>
    </Card>
  );
};

const AdvancedFilters = () => {
  const [filters, setFilters] = useAtom(filtersAtom);
  const ctx = api.useContext();

  const wallets = ctx.wallets.get
    .getData()
    ?.map((w) => ({ id: w.id, label: w.name }));

  const categoriesIn = ctx.categories.get
    .getData()
    ?.filter((c) => c.type === "in")
    .map((c) => ({ id: c.id, label: c.name }));
  const categoriesOut = ctx.categories.get
    .getData()
    ?.filter((c) => c.type === "out")
    .map((c) => ({ id: c.id, label: c.name }));

  if (!wallets || !categoriesIn || !categoriesOut) return <Loader />;

  return (
    <div className="flex flex-col gap-4 pt-4">
      <div className="-mb-2">
        <div className="font-medium capitalize mb-2">Testo</div>

        <div className="relative">
          <Input
            type="text"
            placeholder="Cerca nel contenuto"
            value={filters.text}
            onChange={(e) =>
              setFilters((f) => ({ ...f, text: e.target.value }))
            }
          />
        </div>
      </div>

      <div>
        <div className="font-medium capitalize mb-2">Conti</div>

        <CheckboxGroup
          elements={wallets}
          masterLabel="Tutti i conti"
          type="wallets"
        />
      </div>

      <div>
        <div className="font-medium capitalize mb-2">Categorie</div>

        <CheckboxGroup
          elements={categoriesIn}
          masterLabel="Tutti le entrate"
          type="categoriesIn"
        />

        <div className="mb-4"></div>
        <CheckboxGroup
          elements={categoriesOut}
          masterLabel="Tutti le uscite"
          type="categoriesOut"
        />

        <div className="mb-4"></div>
        <CheckboxGroup
          elements={[]}
          masterLabel="Tutti i trasferimenti"
          type="transfer"
        />
      </div>
    </div>
  );
};

type Args =
  | {
      action: "ToggleMaster";
      set: keyof Unchecked;
    }
  | {
      action: "Toggle";
      set: keyof Unchecked;
      id: string;
      elements: string[];
    };

const checkboxesAtom = atom(null, (get, set, args: Args) => {
  if (args.action === "ToggleMaster") {
    set(filtersAtom, (f) => ({
      ...f,
      [args.set]: f[args.set] ? undefined : new Set<string>(),
    }));
    return;
  }

  let current = get(filtersAtom)[args.set];

  if (!current) {
    set(filtersAtom, (f) => ({ ...f, [args.set]: new Set([args.id]) }));
    return;
  }

  if (current.size === 0) current = new Set(args.elements);

  if (current.has(args.id)) current.delete(args.id);
  else current.add(args.id);

  set(filtersAtom, (f) => ({
    ...f,
    [args.set]: current?.size === 0 ? undefined : current,
  }));
});

interface ICheckbox {
  id: string;
  label: string;
}

type CheckboxGroupProps = {
  elements: ICheckbox[];
  masterLabel: string;
  type: Args["set"];
};

const CheckboxGroup: FC<CheckboxGroupProps> = ({
  elements,
  masterLabel,
  type,
}) => {
  const filters = useAtomValue(filtersAtom);
  const [, set] = useAtom(checkboxesAtom);

  const excludedCheckboxes = filters[type];

  const masterChecked = !excludedCheckboxes;

  return (
    <div className="cbgroup">
      <Checkbox
        checked={masterChecked}
        onChange={() =>
          set({
            action: "ToggleMaster",
            set: type,
          })
        }
      >
        {masterLabel}
      </Checkbox>
      <div className="ml-3">
        {elements.map(({ id, label }) => {
          const blacklisted = excludedCheckboxes
            ? excludedCheckboxes.size === 0 || excludedCheckboxes.has(id)
            : false;

          return (
            <div key={id} className="mt-1 lg:mt-0">
              <Checkbox
                checked={!blacklisted}
                onChange={() =>
                  set({
                    elements: elements.map((e) => e.id),
                    action: "Toggle",
                    set: type,
                    id,
                  })
                }
              >
                {label}
              </Checkbox>
            </div>
          );
        })}
      </div>
    </div>
  );
};
