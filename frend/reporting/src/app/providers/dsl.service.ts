import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { ConfigurationRepository } from './configuration-repository.service';

export interface ReportDataResult {
  data: Array<Record<string, any>>;
  reportColumnNames: string[];
  executionTimeMs: number;
  totalRows: number;
  truncated: boolean;
}

/** One column as the tabulator DSL writes it: `label` is its heading; its other settings are Tabulator's. */
export interface TabulatorColumnDto {
  field?: string;
  label?: string;
  columns?: TabulatorColumnDto[]; // a column group's columns
  [k: string]: unknown;
}

/** The parsed tabulator DSL: its height, whether its clicks filter, its Tabulator settings verbatim, its columns. */
export interface TabulatorOptionsDto {
  height?: string | number;
  clicksFilter?: boolean;
  options?: Record<string, any>; // the table's tabulator.info settings (layout, pagination, etc.)
  columns?: TabulatorColumnDto[];
  namedOptions?: Record<string, TabulatorOptionsDto>; // componentId → options for aggregator reports
}

/** What rb-tabulator's own `options`, `columns` and `clicksFilter` properties take: Tabulator's words. */
export interface TabulatorProperties {
  options: Record<string, unknown>;
  columns?: Record<string, unknown>[];
  clicksFilter: boolean;
}

/** A DSL column as Tabulator takes it: its `label` is Tabulator's `title`, in a group's columns too. */
function tabulatorColumn(column: TabulatorColumnDto): Record<string, unknown> {
  const { label, columns, ...rest } = column;
  const out: Record<string, unknown> = { ...rest };
  if (label !== undefined) out['title'] = label;
  if (columns) out['columns'] = columns.map(tabulatorColumn);
  return out;
}

/** rb-tabulator's properties made from a parsed tabulator DSL: the settings with its height, the columns in Tabulator's words. */
export function tabulatorProperties(parsed: TabulatorOptionsDto): TabulatorProperties {
  const options: Record<string, unknown> = { ...(parsed.options ?? {}) };
  if (parsed.height !== undefined) options['height'] = parsed.height;
  const properties: TabulatorProperties = { options, clicksFilter: parsed.clicksFilter === true };
  if (parsed.columns?.length) properties.columns = parsed.columns.map(tabulatorColumn);
  return properties;
}

export interface ChartOptionsDto {
  type?: string;
  labelField?: string; // Which column from reportData to use for X-axis labels
  seriesField?: string; // Optional column whose values become one dataset each
  options?: any; // Chart.js options passthrough
  datasets?: Array<{ field?: string; label?: string; type?: string; [k: string]: any }>; // Series/dataset configurations
  namedOptions?: Record<string, ChartOptionsDto>; // componentId → options for aggregator reports
}

export interface PivotTableOptionsDto {
  rows?: string[]; // Fields to use as row headers
  cols?: string[]; // Fields to use as column headers
  values?: string[]; // Fields to aggregate on
  aggregation?: string; // a word: 'count', 'sum', 'average', ...
  type?: string; // a word: 'table', 'heatmap', 'rowHeatmap', 'columnHeatmap', or a chart
  rowOrder?: string; // 'key_a_to_z', 'value_a_to_z', 'value_z_to_a'
  colOrder?: string; // 'key_a_to_z', 'value_a_to_z', 'value_z_to_a'
  rowTotals?: boolean;
  colTotals?: boolean;
  exclude?: Record<string, string[]>; // per field, the values left out
  table?: string; // the table the server aggregates
  // The pivot library's own tuning: hiddenAttributes, hiddenFromAggregators, hiddenFromDragDrop,
  // menuLimit, unusedOrientationCutoff, sorters, derivedAttributes
  options?: Record<string, unknown>;
  namedOptions?: Record<string, PivotTableOptionsDto>; // componentId → options for aggregator reports
}

@Injectable({
  providedIn: 'root',
})
export class DslService {
  constructor(
    protected apiService: ApiService,
    protected settingsService: ConfigurationRepository,
  ) {}

  async parseParameters(
    groovyDslCode: string,
    connectionCode?: string,
  ): Promise<import('./configuration-repository.service').ReportParameter[]> {
    const body: any = { dslCode: groovyDslCode };
    if (connectionCode) body.connectionCode = connectionCode;
    const resp = await this.apiService.post(`/dsl/reportparameters/parse`, body);
    return resp?.parameters ?? resp;
  }

  async parseTabulator(
    groovyDslCode: string,
  ): Promise<TabulatorOptionsDto> {
    const resp = await this.apiService.post(`/dsl/tabulator/parse`, { dslCode: groovyDslCode });
    return resp?.options ?? resp;
  }

  async parseChart(
    groovyDslCode: string,
  ): Promise<ChartOptionsDto> {
    const resp = await this.apiService.post(`/dsl/chart/parse`, { dslCode: groovyDslCode });
    return resp?.options ?? resp;
  }

  async parsePivot(
    groovyDslCode: string,
  ): Promise<PivotTableOptionsDto> {
    const resp = await this.apiService.post(`/dsl/pivot/parse`, { dslCode: groovyDslCode });
    return resp?.options ?? resp;
  }
}
