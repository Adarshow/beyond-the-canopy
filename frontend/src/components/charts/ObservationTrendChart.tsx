import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrendPoint } from "../../types/overview";
import { axisTick, chartColors, formatThousands, tooltipStyle } from "./chartTheme";

interface DotProps {
  cx?: number;
  cy?: number;
  index?: number;
}

export function ObservationTrendChart({ data, label }: { data: TrendPoint[]; label: string }) {
  const peakIndex = data.reduce((best, point, index) => (point.count > data[best].count ? index : best), 0);

  return (
    <div className="h-44 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval={0} tickMargin={8} padding={{ left: 16, right: 16 }} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={formatThousands} tickCount={4} allowDecimals={false} domain={[0, "auto"]} />
          <Tooltip {...tooltipStyle} formatter={(value) => [Number(value).toLocaleString(), "Observations"]} />
          <Area
            type="linear"
            dataKey="count"
            stroke={chartColors.primary}
            strokeWidth={2.2}
            fill={chartColors.primary}
            fillOpacity={0.12}
            animationDuration={400}
            dot={({ cx, cy, index }: DotProps) => (
              <circle
                key={`dot-${index}`}
                cx={cx}
                cy={cy}
                r={index === peakIndex ? 4.5 : 4}
                fill={chartColors.surface}
                stroke={index === peakIndex ? chartColors.lime : chartColors.primary}
                strokeWidth={2}
              />
            )}
            activeDot={{ r: 5, fill: chartColors.primary, stroke: chartColors.surface, strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
