import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { TransactionWithJoins } from "@paxol/api/src/types";

import { runningTotals } from "~/utils/cashFlow";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "~/components/ui/chart";

export function MontlyGraph(props: {
  data: TransactionWithJoins[];
  start: moment.Moment;
  middle: moment.Moment;
  end: moment.Moment;
  budget: number;
}) {
  const data = useChartData(props);

  // A line needs two points: on the first day of a period, draw a dot instead.
  // Without animation, as recharts can leave the dot hidden waiting for its end
  const dotIfOneDay = (line: "current" | "previous") =>
    data.filter((day) => day[line] !== undefined).length === 1
      ? { dot: true, isAnimationActive: false }
      : { dot: false };

  return (
    <ChartContainer
      config={{
        current: {
          label: "Current",
          color: "#fb2c36",
        },
        budget: {
          label: "Budget",
          color: "#2eb88a",
        },
        previous: {
          label: "Previous",
          color: "#e88c30",
        },
      }}
      className="min-h-[350px] w-full"
    >
      <LineChart
        data={data}
        margin={{
          top: 20,
          right: 20,
          left: 20,
          bottom: 20,
        }}
      >
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          // tickMargin={8}
          tickFormatter={(value) => `${value}`}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          // tickMargin={8}
          tickFormatter={(value) => `€${value}`}
        />
        <ChartTooltip content={<ChartTooltipContent />} />

        {/* Current month expenses (solid line) */}
        <Line
          type="monotone"
          dataKey="current"
          stroke="#fb2c36"
          strokeWidth={2}
          {...dotIfOneDay("current")}
        />

        {/* Budget line (dotted) */}
        <Line
          type="monotone"
          dataKey="budget"
          stroke="#2eb88a"
          strokeWidth={2}
          strokeDasharray="5 5"
          dot={false}
        />

        {/* Previous month expenses (dotted) */}
        <Line
          type="monotone"
          dataKey="previous"
          stroke="#e88c30"
          strokeWidth={2}
          strokeDasharray="3 3"
          {...dotIfOneDay("previous")}
        />
      </LineChart>
    </ChartContainer>
  );
}

function useChartData(props: {
  data: TransactionWithJoins[];
  start: moment.Moment;
  middle: moment.Moment;
  end: moment.Moment;
  budget: number;
}) {
  return useMemo(() => {
    const previous = runningTotals(props.data, {
      from: props.start.toISOString(),
      to: props.middle.clone().subtract(1, "millisecond").toISOString(),
    });
    const current = runningTotals(props.data, {
      from: props.middle.toISOString(),
      to: props.end.toISOString(),
    });

    const days = Math.max(
      props.middle.diff(props.start, "days"),
      // `end` is the last instant of the period, not the start of the next one
      props.end.diff(props.middle, "days") + 1,
    );

    // Each line ends with its period, or today
    return Array.from({ length: days }, (_, i) => ({
      day: i + 1,
      previous: previous[i]?.expenses,
      current: current[i]?.expenses,
      budget: props.budget,
    }));
  }, [props.data, props.start, props.middle, props.end, props.budget]);
}
