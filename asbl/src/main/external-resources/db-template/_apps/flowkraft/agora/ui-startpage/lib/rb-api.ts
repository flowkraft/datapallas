// The Agora's one client of the DataPallas API: every call a page of this app makes to DataPallas is
// here, by the REST names the server has (contracts/rest/endpoints.txt; CallerUrlsSpec reads this file).
//
// Calls go through this app's own server-side proxy (app/api/dp/[...path]/route.ts) rather than
// straight to port 9090. Two reasons: it is same-origin, so no CORS is involved and the browser sends
// the session cookie normally; and the backend credential stays on the server instead of being handed
// to every script on the page. Never point this at :9090 again.

import type { SchemaInfo, ConnectionInfo, QueryResult } from "@/lib/explore-data/types";
import type { CubeSelection } from "@/lib/stores/canvas-store";
import type { CallerAttributes, LockedParams, ReportParameter, ShareLink } from "@/lib/explore-data/share-api";

/** The proxy's address for DataPallas's `/api`: also what the web components are given as `api-base-url`. */
export const RB_BASE = "/api/dp";

/**
 * Asks for something, and once more a second later when no answer came at all. The browser drops a request so when the network
 * changes under it: another Wi-Fi, a laptop waking up, or a container starting where Docker runs. The web components do the same
 * (`fetchOnceMoreIfUnanswered` in rb-client.ts). Only for calls that change nothing. A refusal and an error are answers.
 */
const reads = {
  async fetch(url: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch (unanswered) {
      if (!init.signal?.aborted) await new Promise((resume) => setTimeout(resume, 1000));
      if (init.signal?.aborted) throw unanswered;
      return fetch(url, init);
    }
  },
};

/** DataPallas answered, and not with what was asked for. */
export class Refused extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); }
}

/** Why DataPallas did not do what somebody asked for, as the end of a message; `error` is what a call here was rejected with. */
export function whyNotDone(error: unknown): string {
  // 502 to 504: a proxy, the Agora's own too, answers for a DataPallas that does not
  return error instanceof Refused && ![502, 503, 504].includes(error.status) ? `DataPallas answered with an error (${error.status}).` : "DataPallas did not answer.";
}

// --- Who is asking ---

/** Mirrors the backend `IdentityDto`, of which only these fields matter here. */
export type Identity = {
  mode: "standalone" | "tenant" | "gateway";
  authenticated: boolean;
  user: { username: string } | null;
  roles: string[];
  capabilities: Record<string, boolean>;
};

/**
 * Who is asking (`GET /api/auth/me`), or null when it did not answer. Also what earns a CSRF token:
 * the backend sets it on any response and the proxy relays it, so the sign-in POST has one to echo.
 */
export async function fetchIdentity(): Promise<Identity | null> {
  const res = await reads.fetch(`${RB_BASE}/auth/me`, { headers: { Accept: "application/json" } });
  return res.ok ? res.json() : null;
}

/** Whether the shipped account still has its original password (`GET /api/auth/first-run`), or null. */
export async function fetchFirstRun(): Promise<
  { usingDefaultCredentials?: boolean; defaultUsername: string; defaultPassword: string } | null
> {
  const res = await reads.fetch(`${RB_BASE}/auth/first-run`, { headers: { Accept: "application/json" } });
  return res.ok ? res.json() : null;
}

/** Signs in (`POST /api/auth/login`): the answer itself, whose status and identity the form reads. */
export function logIn(username: string, password: string): Promise<Response> {
  return fetch(`${RB_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

/** Signs out (`POST /api/auth/logout`). Never rejects: the page reloads either way. */
export async function logOut(): Promise<void> {
  await fetch(`${RB_BASE}/auth/logout`, { method: "POST" }).catch(() => undefined);
}

/** The dashboards the signed-in person may open (`GET /api/me/dashboards`), or null when it did not answer. */
export async function fetchMyDashboards(): Promise<
  { dashboards?: { id: string; name: string }[]; defaultDashboard?: string | null } | null
> {
  const res = await reads.fetch(`${RB_BASE}/me/dashboards`, { headers: { Accept: "application/json" } });
  return res.ok ? res.json() : null;
}

// --- The installation ---

/** Asks DataPallas to restart the datapallas-agora-lc service (`POST /api/system/services/execute`); true when it accepted. */
export async function restartLettaCodeService(): Promise<boolean> {
  try {
    const res = await fetch(`${RB_BASE}/system/services/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "system service app restart datapallas-agora-lc" }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// --- AI prompts ---

/** One of the AI prompts DataPallas ships, without its text. */
export type AiPromptMeta = { id: string; title: string; description?: string; tags?: string[]; category?: string };

/** The AI prompts DataPallas ships (`GET /api/system/ai-prompts`). Rejects with the status when refused. */
export async function fetchAiPrompts(): Promise<AiPromptMeta[]> {
  const res = await reads.fetch(`${RB_BASE}/system/ai-prompts`, { cache: "no-store" });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  const all = await res.json();
  return Array.isArray(all) ? all : [];
}

/** One AI prompt's text (`GET /api/system/ai-prompts/{promptId}`). */
export async function fetchAiPromptText(promptId: string): Promise<string> {
  const res = await reads.fetch(`${RB_BASE}/system/ai-prompts/${encodeURIComponent(promptId)}`);
  if (!res.ok) throw new Error(`Prompt "${promptId}" not found (HTTP ${res.status})`);
  const prompt = await res.json();
  return String(prompt?.promptText ?? "");
}

// --- DSL text ---

/** A widget's options as DSL text (`POST /api/dsl/{kind}/serialize`). */
export async function serializeDsl(kind: string, options: unknown): Promise<string> {
  const res = await reads.fetch(`${RB_BASE}/dsl/${kind}/serialize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ options }),
  });
  if (!res.ok) throw new Refused(res.status);
  const answer = await res.json();
  return String(answer?.dslCode ?? "");
}

/** One mistake in DSL text: the line it stands in (from 1; 0 for one nobody knows), the word it is about, and what to do about it. */
export interface CodeProblem { line: number; word: string; message: string }

/**
 * DSL text read back (`POST /api/dsl/{kind}/parse`): `options` for a widget, `parameters` for the report parameters, and `problems`, what
 * is wrong with it: empty for text that is right. `columns`: the names the data of the widget has.
 */
export async function parseDsl<Options = Record<string, unknown>>(
  kind: string,
  dslCode: string,
  { columns }: { columns?: string[] } = {},
): Promise<{ options?: Options; parameters?: ReportParameter[]; problems: CodeProblem[] }> {
  const refused = (message: string) => ({ problems: [{ line: 0, word: "", message }] });
  let res: Response;
  try {
    res = await reads.fetch(`${RB_BASE}/dsl/${kind}/parse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dslCode, columns }),
    });
  } catch {
    return refused("The server does not answer, so this code could not be checked.");
  }
  const answer = await res.json().catch(() => ({}));
  if (res.ok) return { ...answer, problems: answer?.problems ?? [] };
  return answer?.problems?.length ? { problems: answer.problems } : refused(answer?.message || answer?.error || `This code could not be checked (HTTP ${res.status}).`);
}

// Module-level singleton: fires once per app load, shared by all callers.
// Multiple AiHelpDialog mounts all await the same promise instead of each
// firing a separate request that races on the backend static field.
let _copilotUrlPromise: Promise<string> | null = null;

export function fetchCopilotUrl(): Promise<string> {
  if (!_copilotUrlPromise) {
    _copilotUrlPromise = reads.fetch(`${RB_BASE}/system/info/copilot-url`)
      .then((res) => {
        if (!res.ok) return "https://www.google.com/aimode";
        return res.text().then((url) => url?.trim() || "https://www.google.com/aimode");
      })
      .catch(() => "https://www.google.com/aimode");
  }
  return _copilotUrlPromise;
}

// The database type ("duckdb", "postgres", …) behind each connection this page has heard of, for who writes SQL for it. The list names the
// connections a person may pick; a canvas may stand on one it leaves out, a sample while the samples are hidden, and that one is asked for by
// its own id. Null when DataPallas answered and has no type to tell. What got no answer is not here, and is asked for again.
const _connectionTypes = new Map<string, string | null>();
const _connectionTypePromises = new Map<string, Promise<void>>();
let _isConnectionListRead = false;

export async function fetchConnections(): Promise<ConnectionInfo[]> {
  const res = await reads.fetch(`${RB_BASE}/connections?type=database`);
  if (!res.ok) throw new Error("Failed to load connections");
  const answer = await res.json();
  const list: ConnectionInfo[] = Array.isArray(answer) ? answer : [];
  for (const c of list) _connectionTypes.set(c.connectionCode, c.dbserver?.type ?? null);
  _isConnectionListRead = true;
  return list;
}

/** The type of one connection, asked for by its id. A refusal is an answer; a DataPallas that does not answer is none (`whyNotDone`). */
async function fetchConnectionType(connectionId: string): Promise<string | null> {
  const res = await reads.fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}`);
  if ([502, 503, 504].includes(res.status)) throw new Refused(res.status);
  return res.ok ? (await res.json())?.connection?.databaseserver?.type ?? null : null;
}

/** The database type behind a connection ("sqlite", "postgres", "mysql", …), or null while it is not known: callers fall back to a default. */
export function getConnectionType(connectionId: string | null | undefined): string | null {
  return connectionId ? _connectionTypes.get(connectionId) ?? null : null;
}

/** True once the type behind this connection is known, or, with no connection to ask about, once the list is. SQL written before would be
 *  written in the default dialect, SQLite's (typeof, strftime), and sent to whatever the database really is. */
export function hasConnectionType(connectionId: string | null | undefined): boolean {
  return connectionId ? _connectionTypes.has(connectionId) : _isConnectionListRead;
}

/** Idempotent: the in-flight or completed reading of what `hasConnectionType` waits for. Never rejects. */
export function ensureConnectionTypeLoaded(connectionId: string | null | undefined): Promise<void> {
  if (hasConnectionType(connectionId)) return Promise.resolve();
  const key = connectionId ?? "";
  const inFlight = _connectionTypePromises.get(key);
  if (inFlight) return inFlight;
  const loading = (connectionId
    ? fetchConnectionType(connectionId).then((type) => { _connectionTypes.set(connectionId, type); })
    : fetchConnections().then(() => {}))
    .catch(() => {})
    .finally(() => { _connectionTypePromises.delete(key); });
  _connectionTypePromises.set(key, loading);
  return loading;
}

export async function fetchSchema(connectionId: string): Promise<SchemaInfo> {
  const res = await reads.fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}/schema`);
  if (!res.ok) throw new Error("Failed to load schema");
  return res.json();
}

/** The links between the tables of a connection that people told, as the text that is kept; empty when nobody told one. */
export async function fetchToldLinks(connectionId: string): Promise<string> {
  const res = await reads.fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}/metadata/linked-tables`);
  if (!res.ok) throw new Error("Failed to read the links between the tables");
  return ((await res.json()) as { content?: string }).content ?? "";
}

/** Keeps them beside the connection, for every canvas on it. Only who may change the connection can: anybody else gets an error. */
export async function keepToldLinks(connectionId: string, content: string): Promise<void> {
  const res = await fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}/metadata/linked-tables`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  await res.text().catch(() => "");
  if (!res.ok) throw new Error(`The links between the tables could not be kept (${res.status})`);
}

/** A DataZeus dataset's working copy: made yet, and whether an update brought other shipped data since. */
export type WorkingCopyState = { workingCopy: boolean; shippedChanged: boolean };

export async function fetchWorkingCopy(connectionId: string): Promise<WorkingCopyState> {
  const res = await reads.fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}/working-copy`);
  if (!res.ok) throw new Error("Failed to read the dataset's working copy");
  return res.json();
}

/** Puts a DataZeus dataset back as it shipped, for everyone: views, tables, changed rows and temporary tables go. */
export async function resetWorkingCopy(connectionId: string): Promise<WorkingCopyState> {
  const res = await fetch(`${RB_BASE}/connections/${encodeURIComponent(connectionId)}/working-copy/reset`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`The reset failed (${res.status})`);
  return res.json();
}

// The data's today, per connection: the day a `{dataToday}` filter default is read against
// (`CubeDataToday` on the server), so a relative date filter of the Visual tab counts from the same
// day: the day demo data was moved to, today for any other. Null when the server does not say. One
// fetch per connection per page load: the day does not change while the page is open.
const _dataToday = new Map<string, string | null>();
const _dataTodayPromises = new Map<string, Promise<void>>();

/** The day a relative date filter counts from on this connection, or undefined for the browser's own. */
export function getDataToday(connectionId: string | null | undefined): string | undefined {
  return connectionId ? _dataToday.get(connectionId) ?? undefined : undefined;
}

/** True once this connection's day is known (or there is no connection to ask about). */
export function hasDataToday(connectionId: string | null | undefined): boolean {
  return !connectionId || _dataToday.has(connectionId);
}

/** Idempotent: the in-flight or completed fetch of this connection's day. Never rejects. */
export function ensureDataTodayLoaded(connectionId: string | null | undefined): Promise<void> {
  if (!connectionId || _dataToday.has(connectionId)) return Promise.resolve();
  const inFlight = _dataTodayPromises.get(connectionId);
  if (inFlight) return inFlight;
  const loading = reads.fetch(`${RB_BASE}/queries/data-today/${encodeURIComponent(connectionId)}`)
    .then((res) => (res.ok ? res.json() : { today: null }))
    .then((body) => { _dataToday.set(connectionId, typeof body?.today === "string" ? body.today : null); })
    .catch(() => { _dataToday.set(connectionId, null); })
    .finally(() => { _dataTodayPromises.delete(connectionId); });
  _dataTodayPromises.set(connectionId, loading);
  return loading;
}

/** `${dp_user_id}` / `#{dp_attr_customer_id}` — the built-in variables a piece of SQL names. */
const DP_VARIABLE = /[$#]\{(dp_[a-z0-9_]*)\}/g;

/** What a share link or an embedding page says of its viewer (`dp_attr_desk`). Nobody signed in carries any, so here they are empty. */
const VIEWER_ATTRIBUTE = "dp_attr_";

/** The two that are not text: a widget compares them with a date and a timestamp column. */
const DP_VARIABLE_TYPES: Record<string, string> = { dp_today: "date", dp_now: "datetime" };

// One fetch per app load, shared: the values do not change while the page is open, and every
// widget on a canvas would otherwise ask for them at once.
let _userVariablesPromise: Promise<Record<string, string>> | null = null;

/**
 * This caller's own `dp_` variables, for the SQL the authoring screens run.
 *
 * A viewer never comes through here: their values are put into the request by the server, after
 * it has read what they sent, so they cannot name somebody else. The canvas is the one place that
 * assembles SQL in the browser and runs it through `run-sql`, which binds what the caller sends
 * and nothing else — so the author asks the server what it would say about them, and sends that.
 *
 * Empty when the answer is anything but 200 (a viewer's session, an older backend). A variable
 * with no value binds as an empty value and matches no row, which is the safe end of the mistake.
 */
export function fetchUserVariables(): Promise<Record<string, string>> {
  if (!_userVariablesPromise) {
    _userVariablesPromise = reads.fetch(`${RB_BASE}/user-variables`, { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : {}))
      .then((values) => (values && typeof values === "object" ? values as Record<string, string> : {}))
      .catch(() => ({} as Record<string, string>));
  }
  return _userVariablesPromise;
}

/**
 * The `dp_` names the server sets for this caller, for the bind chip to offer (R9).
 *
 * It is the answer to the same `/api/user-variables` the preview fills its values from, so the
 * chip offers exactly what the server binds - never a list typed a second time in the browser.
 * Empty when the caller may not ask (a viewer's session, an older backend): then the chip offers
 * the dashboard's own parameters alone, which is what it did before.
 */
export async function fetchBuiltinParamNames(): Promise<string[]> {
  return Object.keys(await fetchUserVariables());
}

/** The `dp_` names this SQL asks for, each once. */
function dpVariablesNamedBy(sql: string): string[] {
  const named = new Set<string>();
  for (const found of sql.matchAll(DP_VARIABLE)) named.add(found[1]);
  return [...named];
}

export async function executeQuery(
  connectionId: string,
  sql: string,
  filterValues?: Record<string, string>,
  paramTypes?: Record<string, string>,
): Promise<QueryResult> {
  // A cube's accessFilter, and any widget SQL that names ${dp_…}, reaches this one place with
  // its placeholders still in it - that is what the generated text is meant to carry, so that the
  // published dashboard binds the person looking at it. Here there is no such person: the author
  // is running their own SQL, so the author's own values are the ones bound, and the canvas shows
  // them their own rows. Values the caller already sent win: a dashboard parameter the author is
  // trying out is theirs to set, and nothing named dp_ can be declared as one anyway.
  const params: Record<string, string> = { ...(filterValues ?? {}) };
  const types: Record<string, string> = { ...(paramTypes ?? {}) };
  const named = dpVariablesNamedBy(sql);
  if (named.length > 0) {
    const mine = await fetchUserVariables();
    for (const name of named) {
      const value = mine[name] ?? (name.startsWith(VIEWER_ATTRIBUTE) ? "" : undefined);
      if (params[name] === undefined && value !== undefined) params[name] = value;
      if (types[name] === undefined && DP_VARIABLE_TYPES[name]) types[name] = DP_VARIABLE_TYPES[name];
    }
  }

  const body: Record<string, unknown> = { connectionId, sql };
  if (Object.keys(params).length > 0) body.params = params;
  // The declared type of each parameter travels with its value: the backend binds a
  // date as a date and a number as a number, which the strict vendors require and the
  // lenient ones answer differently from one another without.
  if (Object.keys(types).length > 0) body.paramTypes = types;
  const res = await fetch(`${RB_BASE}/queries/run-sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await refusedOrFailed(res, "Query failed"));
  return res.json();
}

/**
 * Runs a Script-mode widget's Groovy: the body of its `component('id') { }` block in the data
 * script the dashboard is published with. The declared parameters travel with the values, so the
 * script's `params` are typed as the published script's are (a date a date, a multiselect a list).
 */
export async function executeScript(
  connectionId: string,
  script: string,
  params?: Record<string, string>,
  parameters?: { id?: string; type?: string; control?: string }[] | null,
): Promise<QueryResult> {
  const body: Record<string, unknown> = { connectionId, script };
  if (params && Object.keys(params).length > 0) body.params = params;
  const declared = (parameters ?? []).map(({ id, type, control }) => ({ id, type, control }));
  if (declared.length > 0) body.parameters = declared;
  const res = await fetch(`${RB_BASE}/queries/run-script`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await refusedOrFailed(res, "Script failed"));
  return res.json();
}

/**
 * The HTML somebody is writing for a widget, filled with its rows (`data`) and with the filters (`params`), as the published widget gets
 * it. `params` of the answer: the filters as a script in it finds them, each by its type. A mistake in it is thrown, with its line.
 */
export async function renderHtml(
  connectionId: string,
  asked: { html: string; data: Record<string, unknown>[]; params: Record<string, string>; parameters: { id?: string; type?: string; control?: string }[] },
  signal?: AbortSignal,
): Promise<{ renderedHtml: string; params: Record<string, unknown> }> {
  const res = await reads.fetch(`${RB_BASE}/queries/render-html`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ connectionId, ...asked }),
    signal,
  });
  if (!res.ok) throw new Error(await refusedOrFailed(res, "The HTML could not be filled in"));
  return res.json();
}

/**
 * Why run-sql or run-script did not answer rows: a failed query or script answers 400 with the
 * error shape, whose message is the database's or the script's own words; a refusal (the role, the
 * connection the plan allows) answers 401 or 403 and is said as one.
 */
async function refusedOrFailed(res: Response, fallback: string): Promise<string> {
  const said = await errorOf(res, fallback);
  return res.status === 401 || res.status === 403 ? `Not allowed: ${said}` : said;
}

// --- Cubes ---

export interface CubeInfo {
  id: string;
  name: string;
  description: string;
  connectionId: string;
  isSample: string; // backend returns "true" / "false" as strings
}

/**
 * List all cube definitions. Filtering by connectionId is done client-side
 * (the backend has no server-side filter).
 */
export async function fetchCubes(): Promise<CubeInfo[]> {
  const res = await reads.fetch(`${RB_BASE}/cubes`);
  if (!res.ok) throw new Error("Failed to load cubes");
  return res.json();
}

/**
 * Load a single cube definition (metadata + Groovy DSL source).
 */
export async function fetchCube(cubeId: string): Promise<{ id: string; name: string; description: string; connectionId: string; dslCode: string; isSample: boolean; cubeName?: string | null }> {
  const res = await reads.fetch(`${RB_BASE}/cubes/${encodeURIComponent(cubeId)}`);
  if (!res.ok) throw new Error("Failed to load cube");
  return res.json();
}

/** The cube SQL calls not answered yet. */
const cubeSqlNotAnswered = new Set<Promise<string>>();

/**
 * Settles once every cube SQL call asked so far has answered. A cube widget takes a new selection only
 * with its SQL, so until then the canvas still holds the selection before it: Publish waits for this,
 * or the filter the author has just applied is not in the dashboard.
 */
export async function cubeSqlAnswered(): Promise<void> {
  while (cubeSqlNotAnswered.size) await Promise.allSettled([...cubeSqlNotAnswered]);
}

/**
 * The SQL of a cube's selection: its dimensions, measures, segments, filters, order and limit
 * (`POST /api/cubes/{cubeId}/sql`, read by `CubeSqlGenerator.buildQuery`).
 */
export function generateCubeSql(
  cubeId: string,
  connectionId: string,
  selection: CubeSelection,
  cubeName?: string | null,
): Promise<string> {
  const answer = askCubeSql(cubeId, connectionId, selection, cubeName);
  cubeSqlNotAnswered.add(answer);
  const answered = () => { cubeSqlNotAnswered.delete(answer); };
  answer.then(answered, answered);
  return answer;
}

async function askCubeSql(
  cubeId: string,
  connectionId: string,
  selection: CubeSelection,
  cubeName?: string | null,
): Promise<string> {
  const id = cubeId && cubeId !== "(default)" ? cubeId : "preview";
  const res = await reads.fetch(`${RB_BASE}/cubes/${encodeURIComponent(id)}/sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      connectionId,
      // The whole selection, in the structured form the backend reads (`CubeSqlGenerator
      // .buildQuery`). The segments go with it: a cube segment is a WHERE clause, and leaving it
      // out gave back the SQL for every row. So do the filters, the order and the limit, so the
      // frozen SQL asks the question the canvas shows.
      dimensions: selection.dimensions,
      measures: selection.measures,
      segments: selection.segments,
      granularities: selection.granularities,
      filters: selection.filters,
      order: selection.order,
      limit: selection.limit,
      // A file's named cube: which one the renderer is showing. Left out, the saved name stands.
      cubeName: cubeName || null,
    }),
  });
  if (!res.ok) throw new Error(await errorOf(res, "Failed to generate SQL"));
  const data = await res.json();
  return data.sql || "";
}

/**
 * The values one dimension of a cube may be filtered by, for the field tree's filter popover:
 * `{values: [[value, label], …], truncated}`.
 *
 * The component is handed this call rather than a cube id it could build a URL from, so the canvas
 * decides what it may ask, the same way a published dashboard's runtime twin does.
 */
export async function fetchCubeFilterOptions(
  cubeId: string,
  dimension: string,
  connectionId: string,
  search: string,
  cubeName?: string | null,
): Promise<unknown> {
  const res = await reads.fetch(`${RB_BASE}/cubes/${encodeURIComponent(cubeId)}/filter-options`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dimension, connectionId, search, cubeName: cubeName || null }),
  });
  if (!res.ok) throw new Error(await errorOf(res, "Failed to load filter values"));
  return res.json();
}

/**
 * What a refused or failed call said, instead of "server error": the error shape's `message`
 * (`{error, message}`, where `error` is only the status's name), or the `error` sentence a bad cube
 * is answered with (`{"error": "…"}`, naming the member and what is wrong with it).
 */
async function errorOf(res: Response, fallback: string): Promise<string> {
  const text = await res.text();
  try {
    const body = JSON.parse(text);
    if (body && typeof body.message === "string" && body.message.trim()) return body.message;
    if (body && typeof body.error === "string" && body.error.trim()) return body.error;
  } catch {
    // Not JSON: whatever the server wrote is still better than nothing.
  }
  return text || fallback;
}

/**
 * Parse a cube DSL code string into a structured CubeOptions object.
 * The result is the shape that <rb-cube-renderer cubeConfig={...} /> expects.
 * cubeName picks the cube the file holds under that name (a loaded cube's cubeName).
 */
export async function parseCubeDsl(dslCode: string, cubeName?: string | null): Promise<unknown> {
  const res = await reads.fetch(`${RB_BASE}/cubes/parse-dsl`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dslCode, cubeName }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || "Failed to parse cube DSL");
  }
  return res.json();
}

// --- Canvas CRUD ---

export async function listCanvases(): Promise<unknown[]> {
  const res = await reads.fetch(`${RB_BASE}/canvases`);
  if (!res.ok) throw new Refused(res.status);
  return res.json();
}

/** What a canvas holds beside its name; `state` as `persistedStateOf` writes it. */
type CanvasContent = { description?: string | null; connectionId?: string | null; state?: string | null };

/** A new canvas, made with its content in one save; without content it is empty. */
export async function createCanvas(name: string, content: CanvasContent = {}): Promise<{ id: string }> {
  const res = await fetch(`${RB_BASE}/canvases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, ...content }),
  });
  if (!res.ok) throw new Refused(res.status);
  return res.json();
}

/** Whether Show Samples is on (Configuration ▸ More Settings; GET /api/system/preferences, open to everyone). "New from a demo" is
 *  offered only then: the demos run on the sample connections, which the connection list shows only then. Not known (the call
 *  failed): offered, as before. */
export async function fetchShowSamples(): Promise<boolean> {
  try {
    const res = await reads.fetch(`${RB_BASE}/system/preferences`);
    if (!res.ok) return true;
    const v = (await res.json())?.settings?.showsamples;
    return v === true || v === "true";
  } catch {
    return true;
  }
}

/** The canvases the dashboard demos ship (#36): what "New from a demo" offers. */
export async function listDemoCanvases(): Promise<{ id: string; name: string; description?: string | null }[]> {
  const res = await reads.fetch(`${RB_BASE}/canvases/demos`);
  if (!res.ok) throw new Refused(res.status);
  return res.json();
}

/** A new canvas, a copy of one shipped demo's (#36). */
export async function createCanvasFromDemo(demoId: string): Promise<{ id: string }> {
  const res = await fetch(`${RB_BASE}/canvases/demos/${encodeURIComponent(demoId)}`, { method: "POST" });
  if (!res.ok) throw new Refused(res.status);
  return res.json();
}

/** A copy of a canvas (#36): its widgets, filters and settings under a new id and "<name> (copy)",
 *  published nowhere. */
export async function duplicateCanvas(canvasId: string): Promise<{ id: string }> {
  const { name, description, connectionId, state } = (await fetchCanvas(canvasId)) as CanvasContent & { name: string };
  return createCanvas(`${name} (copy)`, { description, connectionId, state });
}

export async function fetchCanvas(canvasId: string): Promise<unknown> {
  const res = await reads.fetch(`${RB_BASE}/canvases/${encodeURIComponent(canvasId)}`);
  if (!res.ok) throw new Refused(res.status);
  return res.json();
}

export async function updateCanvas(canvasId: string, body: unknown): Promise<void> {
  const res = await fetch(`${RB_BASE}/canvases/${encodeURIComponent(canvasId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // The answer is read, though nobody needs it: a response nobody reads stays open, and the browser
  // reports every autosave as an aborted request when the page is left.
  await res.text().catch(() => "");
  if (!res.ok) throw new Refused(res.status);
}

/**
 * Delete a canvas. `keepPublished` leaves the dashboard it published, and that dashboard's share
 * links, answering (D2): the delete dialog asks, and the server does what the answer says.
 */
export async function deleteCanvas(canvasId: string, keepPublished = false): Promise<void> {
  const q = keepPublished ? "?keepPublished=true" : "";
  const res = await fetch(`${RB_BASE}/canvases/${encodeURIComponent(canvasId)}${q}`, { method: "DELETE" });
  if (!res.ok) throw new Refused(res.status);
}

/**
 * Unpublish: the dashboard this canvas published goes, with its share links; the canvas stays.
 *
 * The mirror of the publish call, which is a POST to the same path. The answer says what went -
 * `{reportId, shareLinks}`, or nothing at all when the canvas had published nothing.
 */
export async function unpublishDashboard(
  canvasId: string,
): Promise<{ reportId?: string; shareLinks?: number }> {
  const res = await fetch(`${RB_BASE}/canvases/${encodeURIComponent(canvasId)}/export`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Refused(res.status);
  return res.json().catch(() => ({}));
}

// --- Publishing a canvas ---

export interface PublishResult {
  success: boolean;
  reportId: string;
  /** Where the published dashboard opens, as the server says; empty when it did not publish. */
  dashboardUrl: string;
  error?: string;
  /** The widget the server did not publish (HTTP 422), and the half of it that has to be put right. */
  widgetId?: string;
  at?: "question" | "code";
}

/**
 * Publishes a canvas as a DataPallas dashboard (`POST /api/canvases/{canvasId}/export`).
 *
 * No request body is sent: the server reads everything it needs (name, connectionId, widgets,
 * filters, exportedReportCode) from the canvas the client auto-saves, and derives the dashboard's
 * id itself. The answer carries that id, so the client can update its exportedReportCode.
 */
export async function saveDashboardToDataPallas(canvasId: string): Promise<PublishResult> {
  try {
    const res = await fetch(`${RB_BASE}/canvases/${encodeURIComponent(canvasId)}/export`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    const reportId = typeof data?.reportId === "string" ? data.reportId : "";
    const dashboardUrl = typeof data?.dashboardUrl === "string" ? data.dashboardUrl : "";
    if (!res.ok || !data?.success) {
      return {
        success: false, reportId, dashboardUrl,
        error: data?.message || data?.error || `Export failed (HTTP ${res.status})`,
        widgetId: data?.widgetId ?? undefined,
        at: data?.at,
      };
    }
    return { success: true, reportId, dashboardUrl };
  } catch (e) {
    return { success: false, reportId: "", dashboardUrl: "", error: e instanceof Error ? e.message : String(e) };
  }
}

// --- Share links and embed tokens ---

export async function listShareLinks(reportId: string): Promise<ShareLink[]> {
  const res = await reads.fetch(`${RB_BASE}/embed/share-link?reportId=${encodeURIComponent(reportId)}`);
  if (!res.ok) throw new Error("Could not load the share links");
  return res.json();
}

/** The parameters this report declares — the only things a link can lock. */
export async function fetchReportParameters(reportId: string): Promise<ReportParameter[]> {
  const res = await reads.fetch(`${RB_BASE}/reports/${encodeURIComponent(reportId)}/config`);
  if (!res.ok) throw new Error("Could not load the report's parameters");
  const config = await res.json();
  return Array.isArray(config?.parameters) ? config.parameters : [];
}

/**
 * Create a link. The returned URL contains the token and is the ONLY time it is available.
 *
 * @param expiresInDays omit for a link that never expires on its own
 * @param lockedParams  values forced on every request made with this link; omit for none
 * @param attributes    who the recipient is, for widgets filtering on `${dp_attr_<name>}`
 */
export async function createShareLink(
  reportId: string,
  expiresInDays?: number,
  lockedParams?: LockedParams,
  attributes?: CallerAttributes,
): Promise<{ url: string }> {
  const res = await fetch(`${RB_BASE}/embed/share-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reportId, expiresInDays, lockedParams, attributes }),
  });
  // The server refuses an unknown parameter name or a value its required/min/max/pattern reject, and says which
  // one. That message is the whole point of validating at creation — show it instead of a generic
  // failure the person cannot act on.
  if (!res.ok) throw new Error((await messageOf(res)) || "Could not create the share link");
  return res.json();
}

export async function revokeShareLink(linkId: number): Promise<void> {
  const res = await fetch(`${RB_BASE}/embed/share-link/${linkId}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Could not revoke the share link");
}

/**
 * A short-lived embed token for one dashboard (`POST /api/embed/token`), carrying the same locks and
 * attributes a share link would. It is what the embed code hands `<rb-report>`. A portal that
 * embeds the dashboard for real mints a fresh one for each page view with the same call, server to
 * server, so no token outlives the page it was minted for.
 */
export async function mintEmbedToken(
  reportId: string,
  ttlSeconds: number,
  lockedParams?: LockedParams,
  attributes?: CallerAttributes,
): Promise<{ token: string; expiresInSeconds: number }> {
  const res = await fetch(`${RB_BASE}/embed/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reportId, ttlSeconds, lockedParams, attributes }),
  });
  if (!res.ok) throw new Error((await messageOf(res)) || "Could not create the embed token");
  return res.json();
}

/** The error shape's `message`, or "" when the answer has none. */
async function messageOf(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return typeof body?.message === "string" ? body.message : "";
  } catch {
    return "";
  }
}
