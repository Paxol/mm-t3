import type { CashFlow } from "~/utils/cashFlow";
import { Card } from "../Card";

const percent = (ratio: number) => `${(ratio * 100).toFixed(0)} %`;

export const SavingRate: React.FC<{ saving: CashFlow["saving"] }> = ({
  saving: { income, expenses, rate },
}) => {
  const sum = income + expenses;
  const share = (part: number) => (sum > 0 ? `(${percent(part / sum)})` : "");

  return (
    <Card className="dark:text-white">
      <div className="text-lg font-medium dark:text-white mb-3">
        Tasso di risparmio
      </div>
      <div className="flex flex-col overflow-hidden sm:flex-row sm:space-x-4">
        <div className="flex flex-col items-start mt-3">
          <div>
            Entrate: {income.toFixed(2)} €{" "}
            <span className="text-slate-700 dark:text-slate-300">
              {share(income)}
            </span>
          </div>
          <div>
            Uscite: {expenses.toFixed(2)} €{" "}
            <span className="text-slate-700 dark:text-slate-300">
              {share(expenses)}
            </span>
          </div>

          <div className="mt-1">
            Tasso di risparmio: {rate === null ? "–" : percent(rate)}
          </div>
        </div>
      </div>
    </Card>
  );
};
