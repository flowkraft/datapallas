// Shared types for the unified agent chat (ChatAgentPage + transports + hook).

export interface DbConnection {
  code: string;
  name: string;
  db_type: string;
  is_default: boolean;
  /** Full `dbserver` block from the Java API (its type picks the SQL dialect). Connect sends only the code: the
   *  Agora takes the details from DataPallas itself. */
  dbserver?: Record<string, any>;
}

/** Structured result the chat2db (Athena) engine returns in its final `done` frame:
 *  executed SQL, real result rows (the rows shape: data, totalRows, executionTimeMs, truncated), a rendered chart,
 *  and ordered content segments. Agents on the plain OpenAI adapter never populate this — their answer is `content`.
 *  `error` is this page's own: the message of an error frame or of a refused request, for every transport. */
export interface Chat2DBResponse {
  question?: string;
  sql?: string | null;
  data?: Record<string, any>[];
  totalRows?: number;
  executionTimeMs?: number;
  truncated?: boolean;
  explanation?: string | null;
  vizImage?: string | null;
  textResponse?: string | null;
  plantumlCode?: string | null;
  htmlContent?: string | null;
  contentSegments?: { type: string; content: string }[];
  error?: string | null;
  rawContent?: string | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  /** Streamed tokens (all transports) and the final markdown answer (OpenAI-adapter agents). */
  content: string;
  /** The pictures sent with a user's message (JPEG data: URLs, lib/hub-window/pictures.ts). */
  pictures?: string[];
  /** Structured result — chat2db/Athena only. Also carries `error` for every transport. */
  response?: Chat2DBResponse;
  /** Assistant turn lifecycle: queued → streaming → done | stopped | error. */
  status?: "queued" | "streaming" | "done" | "stopped" | "error";
}
