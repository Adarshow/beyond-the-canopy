export const chartColors = {
  surface: "#101713",
  surfaceLow: "#141D18",
  container: "#18231D",
  grid: "#1E2A23",
  outline: "#28332C",
  text: "#EBF3EB",
  muted: "#A1AEA4",
  primary: "#43B581",
  secondary: "#2A4E3D",
  forest: "#173B2B",
  lime: "#A3E635",
  warning: "#EE9800",
  error: "#FF5451",
} as const;

export const axisTick = { fill: chartColors.muted, fontFamily: "Spline Sans Mono, monospace", fontSize: 10 };

export const tooltipStyle = {
  contentStyle: {
    background: chartColors.container,
    border: `1px solid ${chartColors.outline}`,
    borderRadius: 8,
    fontFamily: "Commissioner, sans-serif",
    fontSize: 12,
    color: chartColors.text,
  },
  labelStyle: { color: chartColors.muted, fontFamily: "Spline Sans Mono, monospace" },
  itemStyle: { color: chartColors.text },
  cursor: { stroke: chartColors.outline },
};

export function formatThousands(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(value);
}
