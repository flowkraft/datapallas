/**
 * The server pivot's request and answer (DuckDB/ClickHouse), POST /api/reports/{reportId}/pivot:
 * the widget asks it through the shared client (shared/rb-client.ts).
 */

import type { PivotEngine } from './pivot-types';

// Server-side request/response types matching Java DTOs
// The report is in the URL (POST /api/reports/{reportId}/pivot): the server reads its connection and table there.
export interface ServerPivotRequest {
  /** The pivot widget inside the report: a dashboard's script answers each widget by its id, so a
   *  pivot of script data reads this widget's rows and not the first widget's. */
  componentId?: string;
  /** The filters the reader set, as /data gets them: the script that answers the pivot runs with them. */
  params?: Record<string, string>;
  /** Backend engine (if omitted, backend auto-detects from connection type). */
  engine?: 'duckdb' | 'clickhouse';
  rows?: string[];
  cols?: string[];
  values?: string[];
  /** How the cells are computed, as a word: `count`, `sum`, ... */
  aggregation?: string;
  /** The values left out, per field, as the browser engine leaves them out. */
  exclude?: Record<string, string[]>;
  rowOrder?: 'key_a_to_z' | 'key_z_to_a' | 'value_a_to_z' | 'value_z_to_a';
  colOrder?: 'key_a_to_z' | 'key_z_to_a' | 'value_a_to_z' | 'value_z_to_a';
  includeSubtotals?: boolean;
  limit?: number;
}

export interface ServerPivotResponse {
  data: Record<string, any>[];
  aggregatedData?: Record<string, any>;
  metadata: {
    executionTimeMs: number;
    totalRows: number;
    aggregatorUsed: string;
    cached: boolean;
    availableColumns?: string[];
  };
}

/**
 * Helper to build ServerPivotRequest from PivotTable state.
 */
export function buildServerPivotRequest(
  state: {
    rows?: string[];
    cols?: string[];
    values?: string[];
    aggregation?: string;
    exclude?: Record<string, string[]>;
    rowOrder?: 'key_a_to_z' | 'key_z_to_a' | 'value_a_to_z' | 'value_z_to_a';
    colOrder?: 'key_a_to_z' | 'key_z_to_a' | 'value_a_to_z' | 'value_z_to_a';
  },
  engine?: 'duckdb' | 'clickhouse',
  componentId?: string,
  params?: Record<string, string>,
): ServerPivotRequest {
  return {
    ...(componentId ? { componentId } : {}),
    ...(params && Object.keys(params).length > 0 ? { params } : {}),
    engine,
    rows: state.rows || [],
    cols: state.cols || [],
    values: state.values || [],
    aggregation: state.aggregation || 'count',
    ...(state.exclude && Object.keys(state.exclude).length > 0 ? { exclude: state.exclude } : {}),
    rowOrder: state.rowOrder || 'key_a_to_z',
    colOrder: state.colOrder || 'key_a_to_z',
    includeSubtotals: false,
  };
}
