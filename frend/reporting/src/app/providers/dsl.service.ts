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

/** The parsed tabulator DSL, as rb-tabulator's `config` takes it: its own settings, Tabulator's verbatim, its columns. */
export interface TabulatorOptionsDto {
  height?: string | number;
  clicksFilter?: boolean;
  currency?: string;
  totals?: boolean;
  hiddenColumns?: string[];
  columnOrder?: string[];
  options?: Record<string, any>; // the table's tabulator.info settings (layout, pagination, etc.)
  columns?: TabulatorColumnDto[];
  namedOptions?: Record<string, TabulatorOptionsDto>; // componentId → options for aggregator reports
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
  aggregation?: string; // a word: 'count', 'sum', 'average', ...; without one each value is combined as its name asks
  type?: string; // a word: 'table', 'heatmap', 'rowHeatmap', 'columnHeatmap', or a chart
  rowOrder?: string; // 'key_a_to_z', 'key_z_to_a', 'value_a_to_z', 'value_z_to_a', 'as_in_data'
  colOrder?: string; // the same words
  rowTotals?: boolean;
  colTotals?: boolean;
  subtotals?: boolean;
  fieldList?: boolean; // the fields around the pivot, for readers to rearrange
  columnTitles?: Record<string, string>;
  columnFormats?: Record<string, Record<string, unknown>>; // per field: format, currency, decimals, compact, prefix, suffix, dateUnit
  currency?: string;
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
    connectionId?: string,
  ): Promise<import('./configuration-repository.service').ReportParameter[]> {
    const body: any = { dslCode: groovyDslCode };
    if (connectionId) body.connectionId = connectionId;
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
