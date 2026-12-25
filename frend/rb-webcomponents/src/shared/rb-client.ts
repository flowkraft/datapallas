/**
 * The one way every web component asks the server: the address its `api-base-url` names, the
 * credential its page carries (the `embed-token`; without one, the browser's own session, whose
 * writes carry the CSRF token), one cache for a report's config, one shape for a refusal, and one
 * more try for a read that got no answer at all.
 *
 * <p>Each request names its whole URL here, so `CallerUrlsSpec` (argus/api-contracts) checks every
 * one of them against `rest/endpoints.txt`.
 */
import { refusalMessage, withCsrfHeader } from './session-request.ts';

/** A request the server refused or could not answer: the message is meant for the reader, `code` is the HTTP status. */
export class RbRequestError extends Error {
  readonly code: number;

  constructor(message: string, code: number) {
    super(message);
    this.name = 'RbRequestError';
    this.code = code;
  }
}

/** What a request carries besides its URL; `failure` is what the reader is told when the server gives no reason. */
export interface RbRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  failure?: string;
  /**
   * A POST that only asks (a cube's query, a pivot, a parameter's options) and changes nothing on
   * the server: like a GET, it is sent once more when it got no answer at all. Never set it on a
   * request that writes, or that runs SQL its author typed (`run-sql`, which may write).
   */
  onlyReads?: boolean;
}

/** How long a read that got no answer at all waits before it is sent once more. */
export const PAUSE_BEFORE_ASKING_AGAIN_MS = 1000;

/**
 * Fetches, and sends a read once more when the first try got no answer at all.
 *
 * <p>The browser gives up on a request without an answer when the connection drops, or when the
 * machine's network changes under it (Chromium: `net::ERR_NETWORK_CHANGED`) - a Wi-Fi or VPN
 * switch, a laptop waking up, or, on a machine that runs Docker, any container starting or
 * stopping, as DataPallas's own starter packs do. Asked again a moment later, the server answers;
 * without that, the widget stays empty until the reader reloads the page.
 *
 * <p>Only a read is sent again. A request the server answered, with any status, is not: a refusal
 * or a server error is shown as it is. Nor is one its caller has called off (`signal`), nor a
 * second time: a read that is not answered twice fails as it would have.
 */
export async function fetchOnceMoreIfUnanswered(url: string, init: RequestInit = {}, onlyReads = true): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (unanswered) {
    const calledOff = init.signal?.aborted || (unanswered as { name?: string } | null)?.name === 'AbortError';
    if (!onlyReads || calledOff) throw unanswered;
    await new Promise((resume) => setTimeout(resume, PAUSE_BEFORE_ASKING_AGAIN_MS));
    if (init.signal?.aborted) throw unanswered;
    return fetch(url, init);
  }
}

/** The rows a data endpoint answers: an array, or `{ data }` (`{ data, totalRows, … }`, or a page of them). */
export function rowsOf(answer: unknown): Record<string, unknown>[] {
  if (Array.isArray(answer)) return answer;
  const data = (answer as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? data : [];
}

/** What went wrong, when the answer is the one row a widget is handed instead of its data (`WidgetLimits.overRow` on the server); else null. */
export function failureIn(answer: unknown): string | null {
  const rows = rowsOf(answer);
  const said = rows.length === 1 && Object.keys(rows[0]).length === 1 ? rows[0].ERROR_MESSAGE : undefined;
  if (typeof said !== 'string') return null;
  // The data was read. What somebody wrote around it does not work.
  if (said.startsWith('The HTML of this widget ')) return said;
  // The file the dashboard keeps its questions in means nothing to who reads the dashboard: the reason does.
  const why = said.split('\n')[0].replace(/^Failed to fetch data using script '[^']*': /, '');
  return `The data could not be read. ${why}`;
}

/**
 * What the reader is told of a refused request, with its status: a host page tells a refusal (401,
 * 403) from a failure by it, and the reader can quote it.
 */
function refusal(answer: unknown, status: number, failure: string): string {
  const said = refusalMessage(answer, status, failure);
  return said.includes(`(${status})`) ? said : `${said} (${status})`;
}

// One config per address, report and credential, shared by every widget on the page: a dashboard of
// ten widgets of one report asks for its config once.
const configs = new Map<string, Promise<unknown>>();

/** Forgets every cached config: the next widget asks again. */
export function forgetConfigs(): void {
  configs.clear();
}

/** The questions a cube answers, whoever asks: a dashboard's viewer or the cube's author. */
export interface CubeQuestions {
  filterOptions<T = any>(body: unknown, failure?: string): Promise<T>;
  query<T = any>(body: unknown, failure?: string): Promise<T>;
  drill<T = any>(body: unknown, failure?: string): Promise<T>;
  sql<T = any>(body: unknown, failure?: string): Promise<T>;
}

/** A dashboard's live cube (`/reports/{reportId}/cube/{componentId}/…`): its questions, its shape, the viewer's saved view. */
export interface ReportCube extends CubeQuestions {
  meta<T = any>(failure?: string): Promise<T>;
  saveMyView<T = any>(body: unknown, failure?: string): Promise<T>;
  forgetMyView<T = any>(failure?: string): Promise<T>;
}

/** The author's own cube (`/cubes/{cubeId}/…`): its saved file and its questions. */
export interface AuthorCube extends CubeQuestions {
  load<T = any>(failure?: string): Promise<T>;
}

export interface RbClient {
  readonly apiBaseUrl: string;
  readonly embedToken: string;
  /** The headers of a request: the embed token when the page has one, and the CSRF token on a session write. */
  headers(method?: string, json?: boolean): Record<string, string>;
  /** Sends a request and answers its JSON body; a refusal throws an `RbRequestError`. */
  send<T = any>(url: string, request?: RbRequest): Promise<T>;
  /** `GET /reports/{reportId}/config`, asked once per page. */
  config<T = any>(reportId: string): Promise<T>;
  /** `GET /reports/{reportId}/data`: the answer as it is (rows, or `{ data, totalRows, … }`); a failure handed over as a row throws. */
  data<T = any>(reportId: string, query?: URLSearchParams): Promise<T>;
  /** The URL of `GET /reports/{reportId}/data`, for a table that pages through the server itself. */
  dataUrl(reportId: string, query?: URLSearchParams): string;
  /** `POST /reports/{reportId}/parameter-options`. */
  parameterOptions<T = any>(reportId: string, body: unknown): Promise<T>;
  /** `POST /reports/{reportId}/pivot`. */
  pivot<T = any>(reportId: string, body: unknown, signal?: AbortSignal): Promise<T>;
  /** `POST /queries/run-sql`; an answer of `{ error }` (HTTP 200) throws too. */
  runSql<T = any>(body: unknown): Promise<T>;
  /** `POST /cubes/parse-dsl`. */
  parseCubeDsl<T = any>(body: unknown, failure?: string): Promise<T>;
  reportCube(reportId: string, componentId: string): ReportCube;
  authorCube(cubeId: string): AuthorCube;
}

/** The client of a widget: the address its `api-base-url` names, and the embed token its page carries ('' for none). */
export function rbClient(address: string, embedToken = ''): RbClient {
  const apiBaseUrl = String(address || '').replace(/\/+$/, '');
  const token = String(embedToken || '');
  const id = (value: string) => encodeURIComponent(value);

  function headers(method = 'GET', json = false): Record<string, string> {
    const sent: Record<string, string> = {};
    if (json) sent['Content-Type'] = 'application/json';
    if (token) sent['X-Embed-Token'] = token;
    return method === 'GET' ? sent : withCsrfHeader(sent);
  }

  async function send<T>(url: string, request: RbRequest = {}): Promise<T> {
    const method = request.method ?? 'GET';
    const hasBody = request.body !== undefined;
    const response = await fetchOnceMoreIfUnanswered(url, {
      method,
      headers: headers(method, hasBody),
      body: hasBody ? JSON.stringify(request.body) : undefined,
      signal: request.signal,
    }, method === 'GET' || request.onlyReads === true);
    const answer = await response.json().catch(() => null);
    if (!response.ok) {
      throw new RbRequestError(refusal(answer, response.status, request.failure ?? 'The server could not answer'),
        response.status);
    }
    return answer as T;
  }

  function config<T>(reportId: string): Promise<T> {
    const url = `${apiBaseUrl}/reports/${id(reportId)}/config`;
    const key = `${url} ${token}`;
    let asked = configs.get(key);
    if (!asked) {
      asked = send(url, { method: 'GET', failure: 'The report could not be read' }).catch((failed: unknown) => {
        configs.delete(key);
        throw failed;
      });
      configs.set(key, asked);
    }
    return asked as Promise<T>;
  }

  function dataUrl(reportId: string, query?: URLSearchParams): string {
    const url = `${apiBaseUrl}/reports/${id(reportId)}/data`;
    const asked = query?.toString() ?? '';
    return asked ? `${url}?${asked}` : url;
  }

  async function data<T>(reportId: string, query?: URLSearchParams): Promise<T> {
    const answer = await send<T>(dataUrl(reportId, query), { method: 'GET', failure: 'The data could not be read' });
    const failed = failureIn(answer);
    if (failed) throw new RbRequestError(failed, 200);
    return answer;
  }

  async function runSql<T>(body: unknown): Promise<T> {
    const answer = await send<T & { error?: unknown }>(`${apiBaseUrl}/queries/run-sql`, { method: 'POST', body });
    // run-sql answers a query the database refused with HTTP 200 and `{ error }`.
    if (answer && typeof answer === 'object' && typeof answer.error === 'string' && answer.error) {
      throw new RbRequestError(answer.error, 200);
    }
    return answer;
  }

  function reportCube(reportId: string, componentId: string): ReportCube {
    const report = id(reportId);
    const component = id(componentId);
    return {
      meta: (failure) => send(`${apiBaseUrl}/reports/${report}/cube/${component}/meta`, { method: 'GET', failure }),
      filterOptions: (body, failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/filter-options`,
          { method: 'POST', body, failure, onlyReads: true }),
      query: (body, failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/query`, { method: 'POST', body, failure, onlyReads: true }),
      drill: (body, failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/drill`, { method: 'POST', body, failure, onlyReads: true }),
      sql: (body, failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/sql`, { method: 'POST', body, failure, onlyReads: true }),
      saveMyView: (body, failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/my-view`, { method: 'PUT', body, failure }),
      forgetMyView: (failure) =>
        send(`${apiBaseUrl}/reports/${report}/cube/${component}/my-view`, { method: 'DELETE', failure }),
    };
  }

  function authorCube(cubeId: string): AuthorCube {
    const cube = id(cubeId);
    return {
      load: (failure) => send(`${apiBaseUrl}/cubes/${cube}`, { method: 'GET', failure }),
      filterOptions: (body, failure) =>
        send(`${apiBaseUrl}/cubes/${cube}/filter-options`, { method: 'POST', body, failure, onlyReads: true }),
      query: (body, failure) => send(`${apiBaseUrl}/cubes/${cube}/query`, { method: 'POST', body, failure, onlyReads: true }),
      drill: (body, failure) => send(`${apiBaseUrl}/cubes/${cube}/drill`, { method: 'POST', body, failure, onlyReads: true }),
      sql: (body, failure) => send(`${apiBaseUrl}/cubes/${cube}/sql`, { method: 'POST', body, failure, onlyReads: true }),
    };
  }

  return {
    apiBaseUrl,
    embedToken: token,
    headers,
    send,
    config,
    data,
    dataUrl,
    parameterOptions: (reportId, body) =>
      send(`${apiBaseUrl}/reports/${id(reportId)}/parameter-options`, { method: 'POST', body, onlyReads: true }),
    pivot: (reportId, body, signal) =>
      send(`${apiBaseUrl}/reports/${id(reportId)}/pivot`, { method: 'POST', body, signal, onlyReads: true }),
    runSql,
    parseCubeDsl: (body, failure) =>
      send(`${apiBaseUrl}/cubes/parse-dsl`, { method: 'POST', body, failure, onlyReads: true }),
    reportCube,
    authorCube,
  };
}
