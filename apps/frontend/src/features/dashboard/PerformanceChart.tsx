import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
export default function PerformanceChart({
  series,
  metric,
}: {
  series: { time: string; Response: number | null; Uptime: number }[];
  metric: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={210}>
      <AreaChart
        data={series}
        margin={{ top: 20, right: 16, left: 0, bottom: 0 }}
      >
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--plot)" stopOpacity=".28" />
            <stop offset="100%" stopColor="var(--plot)" stopOpacity=".015" />
          </linearGradient>
        </defs>
        <CartesianGrid
          stroke="var(--edge)"
          vertical={false}
          strokeDasharray="4 4"
        />
        <XAxis
          axisLine={false}
          tickLine={false}
          tickMargin={8}
          stroke="var(--sub)"
          dataKey="time"
          minTickGap={35}
        />
        <YAxis
          domain={
            metric === "Uptime"
              ? [
                  Math.min(99, ...series.map((row) => Math.floor(row.Uptime))),
                  100,
                ]
              : [0, "auto"]
          }
          axisLine={false}
          tickLine={false}
          stroke="var(--sub)"
          unit={metric === "Response" ? "ms" : "%"}
          width={58}
        />
        <Tooltip
          contentStyle={{
            background: "var(--surface)",
            borderRadius: 10,
            border: "1px solid var(--edge)",
          }}
        />
        <Area
          dataKey={metric}
          unit={metric === "Response" ? " ms" : "%"}
          type="monotone"
          strokeWidth={2.5}
          dot={series.length === 1}
          stroke="var(--plot)"
          fill="url(#area)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
