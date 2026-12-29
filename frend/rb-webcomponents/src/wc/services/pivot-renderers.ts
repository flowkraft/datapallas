/**
 * The ways a pivot is shown, by the word of its `type`, and its rows as a Chart.js chart. Its table is in pivot-table.ts.
 */

import type { PivotData } from './pivot-data.ts';
import type { ChartJSData, ChartJSDataset, HeatmapMode } from './pivot-types.ts';
import { inPageColors } from '../../shared/chart-axes.ts';
import { isSlices } from '../../shared/chart-parts.ts';
import type { PageColors } from '../../shared/color-under.ts';
import { NO_NAME } from '../../shared/pivot-fields.ts';

// ============================================================================
// Chart.js Integration - Transform pivot data to Chart.js format
// ============================================================================

export type ChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter' | 'area';

export interface ChartRenderOptions {
  type?: ChartType;
  transpose?: boolean;
  stacked?: boolean;
  horizontal?: boolean;
}

/**
 * Transform PivotData to Chart.js compatible data structure
 * This replaces the Plotly renderers with Chart.js format
 * @param valueTitle what the numbers are, where no field names them
 */
export function transformPivotDataToChartJS(
  pivotData: PivotData,
  valueTitle: string,
  options: ChartRenderOptions = {}
): ChartJSData {
  const { transpose = false } = options;
  
  const rowKeys = pivotData.getRowKeys();
  const colKeys = pivotData.getColKeys();

  // Determine trace keys and datum keys based on transpose
  let traceKeys = transpose ? colKeys : rowKeys;
  let datumKeys = transpose ? rowKeys : colKeys;
  
  if (traceKeys.length === 0) traceKeys = [[]];
  if (datumKeys.length === 0) datumKeys = [[]];

  const nameOf = (key: unknown[]) => key.map((name) => name ?? NO_NAME).join('-') || valueTitle;

  // Labels for X-axis
  const labels = datumKeys.map(nameOf);

  // Datasets
  const datasets: ChartJSDataset[] = traceKeys.map((traceKey) => {
    const data = datumKeys.map((datumKey) => {
      const val = parseFloat(
        String(pivotData.getAggregator(
          transpose ? datumKey : traceKey,
          transpose ? traceKey : datumKey
        ).value())
      );
      return isFinite(val) ? val : null;
    });

    return {
      label: nameOf(traceKey),
      data,
    };
  });

  return { labels, datasets };
}

/**
 * The Chart.js config of a pivot shown as a chart, by its `type` word.
 */
export function getChartConfigForRenderer(
  type: string,
  pivotData: PivotData,
  valueTitle: string,
  page: PageColors
): { type: string; data: ChartJSData; options: any } {
  const rendererConfigs: Record<string, ChartRenderOptions & { chartType: string; chartOptions?: any }> = {
    groupedColumnChart: { chartType: 'bar', transpose: false },
    stackedColumnChart: { chartType: 'bar', transpose: false, stacked: true },
    groupedBarChart: { chartType: 'bar', transpose: true, horizontal: true },
    stackedBarChart: { chartType: 'bar', transpose: true, horizontal: true, stacked: true },
    lineChart: { chartType: 'line', transpose: false },
    dotChart: { chartType: 'scatter', transpose: true, chartOptions: { pointOnly: true } },
    areaChart: { chartType: 'line', transpose: false, chartOptions: { fill: true } },
    scatterChart: { chartType: 'scatter', transpose: false },
    pieChart: { chartType: 'pie', transpose: true },
    doughnutChart: { chartType: 'doughnut', transpose: true },
  };

  const config = rendererConfigs[type] || { chartType: 'bar', transpose: false };
  const chartData = transformPivotDataToChartJS(pivotData, valueTitle, { transpose: config.transpose });

  // Build Chart.js options
  const chartOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    color: page.text,
  };

  if (!isSlices(config.chartType)) {
    const axis = config.stacked ? { stacked: true } : {};
    chartOptions.scales = { x: inPageColors(axis, page), y: inPageColors(axis, page) };
  }

  if (config.horizontal) {
    chartOptions.indexAxis = 'y';
  }

  // Apply any additional chart options
  if (config.chartOptions) {
    // For area chart, set fill on datasets
    if (config.chartOptions.fill) {
      chartData.datasets.forEach((ds) => {
        (ds as any).fill = true;
      });
    }
  }

  return {
    type: config.chartType,
    data: chartData,
    options: chartOptions,
  };
}

// ============================================================================
// Renderer Registry
// ============================================================================

export type RendererType = 'table' | 'chart';

export interface RendererInfo {
  name: string;
  type: RendererType;
  heatmapMode?: HeatmapMode;
}

/** The pivot's types, by the word its `type` names them with; `name` is what its dropdown shows. */
export const renderers: Record<string, RendererInfo> = {
  table: { name: 'Table', type: 'table' },
  heatmap: { name: 'Table Heatmap', type: 'table', heatmapMode: 'full' },
  columnHeatmap: { name: 'Table Col Heatmap', type: 'table', heatmapMode: 'col' },
  rowHeatmap: { name: 'Table Row Heatmap', type: 'table', heatmapMode: 'row' },
  groupedColumnChart: { name: 'Grouped Column Chart', type: 'chart' },
  stackedColumnChart: { name: 'Stacked Column Chart', type: 'chart' },
  groupedBarChart: { name: 'Grouped Bar Chart', type: 'chart' },
  stackedBarChart: { name: 'Stacked Bar Chart', type: 'chart' },
  lineChart: { name: 'Line Chart', type: 'chart' },
  dotChart: { name: 'Dot Chart', type: 'chart' },
  areaChart: { name: 'Area Chart', type: 'chart' },
  scatterChart: { name: 'Scatter Chart', type: 'chart' },
  pieChart: { name: 'Pie Chart', type: 'chart' },
  doughnutChart: { name: 'Doughnut Chart', type: 'chart' },
};

export const pivotTypes = Object.keys(renderers);
