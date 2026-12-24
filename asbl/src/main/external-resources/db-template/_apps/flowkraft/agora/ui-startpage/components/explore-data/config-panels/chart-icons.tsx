import type { ComponentType } from "react";
import type { ChartKind } from "@/lib/explore-data/smart-defaults";

type Icon = ComponentType<{ className?: string }>;

const icon = (path: string, dots: [x: number, y: number, r: number][] = []): Icon => function ChartIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
      {dots.map(([x, y, r]) => <circle key={`${x}-${y}-${r}`} cx={x} cy={y} r={r} fill={r < 2 ? "currentColor" : "none"} stroke={r < 2 ? "none" : "currentColor"} />)}
    </svg>
  );
};

/** Each kind of chart as a small picture of itself. */
export const CHART_ICONS: Record<ChartKind, Icon> = {
  bar: icon("M4 13h4v8H4zM10 8h4v13h-4zM16 4h4v17h-4z"),
  row: icon("M3 4h17v4H3zM3 10h12v4H3zM3 16h7v4H3z"),
  line: icon("M3 3v18h18M6.5 15.5l4-5 4 3 6-8"),
  area: icon("M3 3v18h18M6.5 17.5v-3l4-5 4 3 6-7v12z"),
  combo: icon("M4 16h4v5H4zM10 13h4v8h-4zM16 15h4v6h-4zM4 9.5l6.5-5 4 3L20.5 3"),
  scatter: icon("M3 3v18h18", [[8, 15, 1.4], [11, 9.5, 1.4], [14, 14, 1.4], [16.5, 7, 1.4], [19, 11, 1.4]]),
  bubble: icon("", [[8, 14.5, 5], [17, 8, 4], [18, 18, 2.5]]),
  pie: icon("M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6ZM13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z"),
  doughnut: icon("M12 3v5M19.8 16.5l-4.3-2.5M4.2 16.5 8.5 14", [[12, 12, 9], [12, 12, 4]]),
  boxplot: icon("M12 3v4M12 17v4M9.5 3h5M9.5 21h5M7.5 7h9v10h-9zM7.5 13h9"),
  waterfall: icon("M3 13h4v8H3zM10 7h4v6h-4zM17 7h4v4h-4zM7 13h3M14 7h3"),
  funnel: icon("M3 4h18v4H3zM6 10h12v4H6zM9 16h6v4H9z"),
};
