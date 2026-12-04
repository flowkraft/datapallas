"""Chat2DB's calls to DataPallas: what a connection is, its tables, and running SQL on it.

Chat2DB opens no database itself. DataPallas opens it, applies its read-only rule (AdHocSqlGuard), its row cap and its
timeout (POST /api/queries/run-sql), and answers a refusal with the error shape {error, message}, whose message is
what Chat2DB passes on. The credential is Chat2DB's own machine token (chat2db), which DataPallas writes at each start
to the file DATAPALLAS_TOKEN_FILE names (the installation, mounted read-only); sent as X-API-Key, never logged.
"""

import os
from typing import Any
from urllib.parse import quote

import httpx

TOKEN_FILE = "/datapallas/config/_internal/tokens/chat2db.txt"


class Refused(Exception):
    """DataPallas did not answer the call: its status (502 when it could not be reached) and its own message."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def base_url() -> str:
    """The DataPallas API as this container reaches it."""
    return os.environ.get("DP_API_URL", "http://host.docker.internal:9090/api").rstrip("/")


def token() -> str:
    """Chat2DB's machine token, read at each call (DataPallas replaces a revoked one at its next start)."""
    try:
        with open(os.environ.get("DATAPALLAS_TOKEN_FILE", TOKEN_FILE), encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def _message(answer: httpx.Response) -> str:
    try:
        body = answer.json()
    except ValueError:
        body = None
    if isinstance(body, dict) and body.get("message"):
        return str(body["message"])
    return f"DataPallas answered {answer.status_code}"


def _call(method: str, path: str, body: dict[str, Any] | None = None, timeout: float = 120.0) -> Any:
    sent = token()
    headers = {"Accept": "application/json", **({"X-API-Key": sent} if sent else {})}
    try:
        answer = httpx.request(method, base_url() + path, json=body, headers=headers, timeout=timeout)
    except httpx.HTTPError as e:
        raise Refused(502, f"DataPallas could not be reached at {base_url()}: {e}") from e
    if answer.status_code >= 400:
        raise Refused(answer.status_code, _message(answer))
    return answer.json()


def _one(connection_id: str) -> str:
    return "/connections/" + quote(connection_id, safe="")


def connection(connection_id: str) -> dict[str, Any]:
    """The connection as DataPallas describes it: its name and its databaseserver block (type, ...)."""
    return (_call("GET", _one(connection_id)) or {}).get("connection") or {}


def schema(connection_id: str) -> dict[str, Any]:
    """The connection's tables and their columns (SchemaInfo: tables[].tableName, tables[].columns[])."""
    return _call("GET", _one(connection_id) + "/schema") or {}


def run_sql(connection_id: str, sql: str) -> dict[str, Any]:
    """The rows of one read-only query: {data, totalRows, executionTimeMs, truncated}."""
    return _call("POST", "/queries/run-sql", {"connectionId": connection_id, "sql": sql}) or {}
