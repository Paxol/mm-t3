import { useMemo } from "react";
import dayjs from "dayjs";
import { TransactionWithJoins } from "@paxol/api/src/types";

import { runningTotals } from "~/utils/cashFlow";
import { Card } from "~/components/Card";
import { GradientAreaChart } from "~/components/GradientAreaChart";

export const FlowCard: React.FC<{
  transactions: TransactionWithJoins[] | undefined;
  from: string;
  to: string;
  className?: string;
}> = ({ transactions, from, to, className }) => {
  const data = useMemo(
    () =>
      transactions &&
      runningTotals(transactions, { from, to }).map(({ day, net }) => ({
        name: dayjs(day).format("DD"),
        value: Number(net.toFixed(2)),
      })),
    [transactions, from, to],
  );

  return (
    <Card className={className}>
      <div className="flex flex-col flex-1">
        <div className="flex items-center justify-between space-x-4 mb-4">
          <span className="text-lg font-medium dark:text-white">
            Flusso di cassa
          </span>
        </div>
        <div className="flex-1 relative">
          <div className="absolute inset-0">
            <GradientAreaChart data={data} />
          </div>
        </div>
      </div>
    </Card>
  );
};
