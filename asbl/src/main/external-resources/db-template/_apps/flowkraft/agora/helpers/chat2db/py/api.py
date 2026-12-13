"""
Chat2DB FastAPI Backend

Wraps the Chat2DB engine in a lightweight HTTP API. The SQL runs through DataPallas (datapallas.py); the chart is
drawn here. The Next.js frontend calls these endpoints and renders results natively.

On the wire it uses DataPallas's names: camelCase fields, `connectionId`, the rows as {data, totalRows,
executionTimeMs, truncated}, and every failure as {error, message} (error: the status's name).
"""

import hmac
import json
import math
import os
import secrets
from contextlib import asynccontextmanager
from http import HTTPStatus
from typing import List, Optional

import datapallas
from chat2db import Chat2DB
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

# ---------------------------------------------------------------------------
# Lifespan: init / cleanup
# ---------------------------------------------------------------------------

chat: Optional[Chat2DB] = None

# This install's key, which the Agora shows on connect and on questions (X-Chat2DB-Key). Made here at the first start
# into the datapallas-agora-ch2db-key volume, which only this service (read-write) and the Agora (read-only) mount.
KEY_FILE = os.environ.get("CHAT2DB_KEY_FILE", "/chat2db-key/key")


def ensure_key(path: str = KEY_FILE) -> None:
    """Make the key file if there is none yet (64 hex characters, readable by the Agora's user)."""
    if os.path.isfile(path) and os.path.getsize(path) > 0:
        return
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = f"{path}.tmp"
    with open(tmp, "w") as f:
        f.write(secrets.token_hex(32))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)
    print("chat2db: a new key was made for this install")


def _key(path: str = KEY_FILE) -> str:
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return ""


def require_key(x_chat2db_key: str = Header(default="")) -> None:
    """Connect and questions answer only the Agora: it checked the caller's right to the connection with DataPallas
    and sends the connection details DataPallas holds. No key file: nobody is accepted."""
    want = _key()
    if not want or not hmac.compare_digest(x_chat2db_key.encode(), want.encode()):
        raise HTTPException(status_code=401, detail="not accepted")


@asynccontextmanager
async def lifespan(app: FastAPI):
    global chat
    try:
        ensure_key()
    except OSError as e:
        print(f"chat2db: no key could be made at {KEY_FILE} ({e}); connect and questions are refused")
    chat = Chat2DB()
    yield
    if chat:
        chat.close()
        chat = None


app = FastAPI(title="Chat2DB Fast", lifespan=lifespan)


def error_answer(status: int, message: str) -> JSONResponse:
    """A failure in DataPallas's error shape: {error: the status's name, message}."""
    return JSONResponse(status_code=status, content={"error": HTTPStatus(status).phrase, "message": message})


@app.exception_handler(HTTPException)
async def refused(_: Request, e: HTTPException) -> JSONResponse:
    return error_answer(e.status_code, str(e.detail))


@app.exception_handler(RequestValidationError)
async def malformed(_: Request, e: RequestValidationError) -> JSONResponse:
    where = "; ".join(f"{'.'.join(str(part) for part in one['loc'][1:])}: {one['msg']}" for one in e.errors())
    return error_answer(422, f"The request is not what this route takes ({where}).")


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class Wire(BaseModel):
    """camelCase on the wire (only), snake_case in Python."""
    model_config = ConfigDict(alias_generator=to_camel)


class ConnectRequest(Wire):
    # The connection the Agora let the caller use (it asked DataPallas first). Chat2DB asks DataPallas, with its own
    # token, what it is and which tables it has.
    connection_id: str


class AskRequest(Wire):
    question: str
    send_schema: bool = True
    # The database the question is about, connected through /api/connect or, if Chat2DB does not hold it (a restart, the
    # idle sweep), on this question (the Agora checked first that the caller may use it).
    # Empty: a DataPallas product question, answered without a database.
    connection_id: Optional[str] = None
    # Pictures sent with the question (data: URLs), passed to Athena after the prompt.
    images: List[str] = []


class SqlRequest(Wire):
    sql: str
    # The database to run the query on. Empty: the one connected, while exactly one is.
    connection_id: Optional[str] = None


# Who is asking, as the Agora names them (it asks DataPallas). It only keeps one person's
# last result ("now chart that") apart from another's; it grants nothing, and the Agora
# checks the caller's right to a connection before forwarding anything here.
USER_HEADER = "X-DataPallas-User"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _sanitize_for_json(value):
    """Make a value JSON-serializable: drop NaN/Inf floats, and coerce non-native
    scalars — JDBC Java BigInteger/BigDecimal (via JayDeBeApi, common on DuckDB
    SUM/COUNT), numpy numbers, Decimal, dates — to native Python numbers or strings
    so json.dumps never fails on a query result."""
    if value is None or isinstance(value, (str, bool)):
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return None if (math.isnan(value) or math.isinf(value)) else value
    if isinstance(value, (list, dict)):
        return value
    # Non-native (Java BigInteger/BigDecimal, numpy, Decimal, datetime, bytes, ...):
    # the string form carries the numeric/text value — parse to int/float, else keep string.
    s = str(value)
    try:
        return int(s)
    except (ValueError, TypeError):
        pass
    try:
        f = float(s)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except (ValueError, TypeError):
        return s


def _df_to_records(df):
    """Convert DataFrame to JSON-safe list of dicts."""
    records = df.to_dict(orient="records")
    return [
        {k: _sanitize_for_json(v) for k, v in row.items()}
        for row in records
    ]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    connected = chat.connected_ids() if chat is not None else []
    return {
        "status": "ok",
        "connected": bool(connected),
        "connectionIds": connected,
    }


@app.post("/api/connect", dependencies=[Depends(require_key)])
def connect(req: ConnectRequest):
    """Connect a database the Agora let its caller use: Chat2DB asks DataPallas what it is and which tables it has.
    No connection is opened here (DataPallas runs the queries), and there is no /api/connections here on purpose:
    the Java backend lists them.

    One per connection id, shared by everybody asking about that database: connecting it again asks again."""
    try:
        database = chat.connect(req.connection_id)
    except datapallas.Refused as e:
        raise passed_on(e) from e
    return {
        "connected": True,
        "connectionId": database.connection_id,
        "schema": database.schema,
    }


def passed_on(e: datapallas.Refused) -> HTTPException:
    """DataPallas's answer to Chat2DB, for the Agora: a refused query or an unknown connection as they are (400, 404),
    anything else (Chat2DB's own token refused, DataPallas down) as the 502 it is for the caller."""
    return HTTPException(status_code=e.status if e.status in (400, 404) else 502, detail=str(e))


def _result_to_dict(result):
    """A QueryResult as the frontend reads it (a failed one is sent as an error, never in an answer)."""
    return {
        "question": result.question,
        "sql": result.sql or None,
        "data": _df_to_records(result.df) if len(result.df) > 0 else [],
        "totalRows": result.total_rows,
        "executionTimeMs": result.execution_time_ms,
        "truncated": result.truncated,
        "explanation": result.explanation,
        "vizImage": result.viz_image,
        "textResponse": result.text_response,
        "plantumlCode": result.plantuml_code,
        "htmlContent": result.html_content,
        "contentSegments": result.content_segments,
        "rawContent": result.raw_content,
    }


def _sse(obj: dict) -> str:
    """Serialize an event dict as one SSE `data:` frame."""
    return f"data: {json.dumps(obj)}\n\n"


@app.post("/api/ask", dependencies=[Depends(require_key)])
def ask(req: AskRequest, x_datapallas_user: str = Header(default="")):
    # No connection guard on purpose: with no DB connected the question is a pure
    # DataPallas product question, which the engine routes to Athena accordingly.
    result = chat.ask(req.question, send_schema=req.send_schema,
                      connection_id=req.connection_id, user=x_datapallas_user, images=req.images)
    if result.error:
        # The question named a database that is not connected here, or DataPallas refused or failed its SQL.
        raise HTTPException(status_code=400, detail=result.error)
    return _result_to_dict(result)


@app.post("/api/ask/stream", dependencies=[Depends(require_key)])
def ask_stream(req: AskRequest, x_datapallas_user: str = Header(default="")):
    """Streaming version of /api/ask (Server-Sent Events).

    Emits {type:"delta",text} tokens as Athena types, then one
    {type:"done", ...full result...}, or {type:"error",message}. Athena's narrative
    streams live; the table + chart are Python post-steps sent in the "done" frame.
    """
    # No connection guard on purpose: with no DB connected the question is a pure
    # DataPallas product question, which the engine routes to Athena accordingly.
    def event_stream():
        try:
            for ev in chat.ask_stream(req.question, send_schema=req.send_schema,
                                      connection_id=req.connection_id, user=x_datapallas_user,
                                      images=req.images):
                kind = ev.get("type")
                if kind == "delta":
                    yield _sse({"type": "delta", "text": ev.get("text", "")})
                elif kind == "result" and ev["result"].error:
                    yield _sse({"type": "error", "message": ev["result"].error})
                elif kind == "result":
                    yield _sse({"type": "done", **_result_to_dict(ev["result"])})
                elif kind == "error":
                    yield _sse({"type": "error", "message": ev.get("message", "error")})
        except Exception as e:  # pragma: no cover - defensive
            yield _sse({"type": "error", "message": str(e)})
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/sql")
def raw_sql(req: SqlRequest):
    connection_id = (req.connection_id or "").strip()
    if not connection_id:
        connected = chat.connected_ids()
        if len(connected) != 1:
            raise HTTPException(status_code=400, detail=(
                "Name the database: connectionId is required while "
                f"{len(connected)} databases are connected." if connected
                else "Not connected to a database. Call /api/connect first."))
        connection_id = connected[0]

    try:
        df, truncated, took = chat.sql(req.sql, connection_id)
    except LookupError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except datapallas.Refused as e:
        # DataPallas's refusal (not read-only, over its row cap) or failure, with its own words
        raise passed_on(e) from e
    return {
        "data": _df_to_records(df),
        "totalRows": len(df),
        "executionTimeMs": took,
        "truncated": truncated,
    }
