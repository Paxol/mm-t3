import React, { FC, Suspense, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Budget, Category } from "@paxol/db";

import { api } from "~/utils/api";
import { budgetPeriod } from "~/utils/budgetPeriod";
import { useToday } from "~/utils/useToday";
import { MontlyGraph } from "~/components/BudgetDialogs/MontlyGraph";
import { Dialog, DialogTitle } from "~/components/Dialog";
import { Loader } from "~/components/Loader";
import { TwButton } from "~/components/TwButton";

type BudgetWithCategory = Budget & {
  category: Category;
};

type BudgetDetailsDialogProps = {
  /** Keep it while the dialog closes, so that it doesn't empty out. */
  item?: BudgetWithCategory;
  open: boolean;
  onClose: () => void;
};

export const BudgetDetailsDialog: FC<BudgetDetailsDialogProps> = ({
  item,
  open,
  onClose,
}) => {
  const [periodOffset, setPeriodOffset] = useState(0);

  useEffect(() => {
    if (open) setPeriodOffset(0);
  }, [open]);

  if (!item) return null;

  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle
        className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
        as="h3"
      >
        Dettagli budget: {item.category.name}
      </DialogTitle>

      <Suspense fallback={<Loader className="mt-16" />}>
        <BudgetDetailsContent
          item={item}
          periodOffset={periodOffset}
          onPreviousClick={() => setPeriodOffset((prev) => prev - 1)}
          onNextClick={() => setPeriodOffset((prev) => prev + 1)}
        />
      </Suspense>
    </Dialog>
  );
};

function BudgetDetailsContent(props: {
  item: BudgetWithCategory;
  /** 0 is the current week or month, -1 the one before. */
  periodOffset: number;

  onPreviousClick: () => void;
  onNextClick: () => void;
}) {
  const { type } = props.item;
  const today = useToday();
  const current = useMemo(
    () => budgetPeriod(type, today, props.periodOffset),
    [type, today, props.periodOffset],
  );
  const previous = useMemo(
    () => budgetPeriod(type, today, props.periodOffset - 1),
    [type, today, props.periodOffset],
  );

  const { data } = api.transactions.getRange.useQuery(
    {
      categories: [props.item.category.id],
      from: previous.from,
      to: current.to,
    },
    { suspense: true },
  );

  if (!data) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex-1">
        <MontlyGraph
          data={data}
          current={current}
          previous={previous}
          budget={props.item.amount}
        />
      </div>

      <div className="flex justify-between items-center">
        <TwButton onClick={props.onPreviousClick}>{"<-"}</TwButton>
        <span>
          {dayjs(current.from).format("DD/MM")} -{" "}
          {dayjs(current.to).format("DD/MM")}
        </span>
        <TwButton onClick={props.onNextClick}>{"->"}</TwButton>
      </div>
    </div>
  );
}
