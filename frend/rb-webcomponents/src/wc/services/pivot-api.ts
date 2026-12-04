/**
 * HTTP client for Server-side Analytics API (DuckDB/ClickHouse)
 * Provides type-safe interface for server-side pivot table operations
 */

import type { PivotEngine } from './pivot-types';
import { withCsrfHeader } from '../../shared/session-request';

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
  vals?: string[];
  aggregatorName?: string;
  /** The browser engine's valueFilter, as it is: each attribute's values left out (`true`). */
  valueFilter?: Record<string, Record<string, boolean>>;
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

export interface ErrorResponse {
  error: string;
  timestamp: number;
}

/**
 * Client for a report's server pivot, POST /api/reports/{reportId}/pivot
 */
export class PivotApiClient {
  public baseUrl: string;
  private abortControllers: Map<string, AbortController>;

  constructor(baseUrl: string = '/api') {
    this.baseUrl = baseUrl;
    this.abortControllers = new Map();
  }

  /**
   * Execute a pivot table query on the server.
   *
   * @param reportId The report whose rows are pivoted
   * @param request The pivot configuration
   * @param requestId Optional ID for request cancellation
   * @param embedToken Optional embed token of the host page, for a DataPallas Server
   * @returns Promise<ServerPivotResponse>
   */
  async executePivot(
    reportId: string,
    request: ServerPivotRequest,
    requestId?: string,
    embedToken?: string
  ): Promise<ServerPivotResponse> {
    const url = `${this.baseUrl}/reports/${encodeURIComponent(reportId)}/pivot`;

    // Create abort controller for this request
    const abortController = new AbortController();
    if (requestId) {
      // Cancel any existing request with same ID
      this.cancelRequest(requestId);
      this.abortControllers.set(requestId, abortController);
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        // A pivot is a POST, so on the browser's own session it carries the CSRF token the
        // server issued - the same helper every other component writes through (D4).
        headers: withCsrfHeader({
          'Content-Type': 'application/json',
          ...(embedToken ? { 'X-Embed-Token': embedToken } : {}),
        }),
        body: JSON.stringify(request),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const error: ErrorResponse = await response.json();
        throw new Error(error.error || `HTTP ${response.status}: ${response.statusText}`);
      }

      const data: ServerPivotResponse = await response.json();
      return data;

    } catch (error) {
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new Error('Request was cancelled');
        }
        throw error;
      }
      throw new Error('Unknown error occurred');

    } finally {
      // Clean up abort controller
      if (requestId) {
        this.abortControllers.delete(requestId);
      }
    }
  }

  /**
   * Cancel an ongoing request by ID.
   *
   * @param requestId The request ID to cancel
   */
  cancelRequest(requestId: string): void {
    const controller = this.abortControllers.get(requestId);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(requestId);
    }
  }

  /**
   * Cancel all ongoing requests.
   */
  cancelAllRequests(): void {
    this.abortControllers.forEach((controller) => controller.abort());
    this.abortControllers.clear();
  }
}

/**
 * Default singleton instance
 */
export const pivotApi = new PivotApiClient();

/**
 * Helper to build ServerPivotRequest from PivotTable state.
 */
export function buildServerPivotRequest(
  state: {
    rows?: string[];
    cols?: string[];
    vals?: string[];
    aggregatorName?: string;
    valueFilter?: Record<string, Record<string, boolean>>;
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
    vals: state.vals || [],
    aggregatorName: state.aggregatorName || 'Count',
    ...(state.valueFilter && Object.keys(state.valueFilter).length > 0 ? { valueFilter: state.valueFilter } : {}),
    rowOrder: state.rowOrder || 'key_a_to_z',
    colOrder: state.colOrder || 'key_a_to_z',
    includeSubtotals: false,
  };
}
