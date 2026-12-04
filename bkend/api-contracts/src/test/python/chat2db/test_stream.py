"""A question streamed through Chat2DB (`POST /api/ask/stream`): its real app, its model stubbed by a local
OpenAI-compatible server writing contracts/chat2db/samples/model-stream.txt (the chunks the Agora's handler writes),
and its database the started server's sample Northwind connection, opened by Chat2DB's own JDBC driver on the
server's copy of the file. Its events are checked against contracts/chat2db/samples/ask-stream.txt, which the Agora's
side reads too (chat2db/agora-side.test.ts)."""

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

import api  # Chat2DB's app: conftest.py puts its folder on the path
from common.server import started_server
from fastapi.testclient import TestClient

SAMPLES = Path(__file__).resolve().parents[4] / "contracts" / "chat2db" / "samples"
SAMPLE_CONNECTION = "rbt-sample-northwind-sqlite-4f2"
QUESTION = "Which are the first three customers?"


def sse_text(name: str) -> str:
    """A sample's SSE text, its `#` comment lines left out."""
    lines = (SAMPLES / name).read_text(encoding="utf-8").splitlines(keepends=True)
    return "".join(line for line in lines if not line.startswith("#"))


def frames(text: str) -> list:
    """The `data:` payloads of an SSE text, `[DONE]` as it is, the rest parsed."""
    payloads = [line[5:].strip() for line in text.splitlines() if line.startswith("data:")]
    return [payload if payload == "[DONE]" else json.loads(payload) for payload in payloads]


def normalised(frame):
    """A frame without what changes from run to run: the time the query took."""
    if isinstance(frame, dict) and "execution_time_ms" in frame:
        return {**frame, "execution_time_ms": "<ms>"}
    return frame


class ModelStub:
    """The model's side of Chat2DB: an OpenAI-compatible endpoint on 127.0.0.1 answering every chat completion with
    samples/model-stream.txt, noting each request it gets."""

    def __init__(self):
        self.requests = []
        stub = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                stub.requests.append({"path": self.path, "body": json.loads(body)})
                answer = sse_text("model-stream.txt").encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Content-Length", str(len(answer)))
                self.end_headers()
                self.wfile.write(answer)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base_url = f"http://127.0.0.1:{self.server.server_address[1]}/v1"

    def close(self):
        self.server.shutdown()


def sample_connection() -> dict:
    """The sample Northwind connection as the started server describes it to the Agora (its `databaseserver`)."""
    server = started_server()
    request = Request(f"{server['baseUrl']}/api/connections/{SAMPLE_CONNECTION}", headers={"X-API-Key": server["apiKey"]})
    with urlopen(request) as answer:
        return json.loads(answer.read())["connection"]


def asked_stream(monkeypatch) -> tuple:
    """The SSE text Chat2DB streams for the question about the sample connection, and what its model was asked."""
    model = ModelStub()
    monkeypatch.setenv("OPENAI_API_BASE", model.base_url)
    try:
        with TestClient(api.app) as client:
            key = {"X-Chat2DB-Key": Path(api.KEY_FILE).read_text(encoding="utf-8").strip()}
            connection = sample_connection()
            connected = client.post("/api/connect", headers=key, json={
                "connection_code": SAMPLE_CONNECTION,
                "connection_name": connection.get("name"),
                "dbserver": connection["databaseserver"],
            })
            assert connected.status_code == 200, connected.text
            streamed = client.post("/api/ask/stream", headers={**key, "X-DataPallas-User": "contracts"}, json={
                "question": QUESTION,
                "connection_code": SAMPLE_CONNECTION,
            })
            assert streamed.status_code == 200, streamed.text
            return streamed.text, model.requests
    finally:
        model.close()


class TestAQuestionStreamedThroughChat2DB:
    def test_it_streams_the_agreed_events_with_the_rows_of_the_sql_its_model_wrote(self, monkeypatch):
        # given
        agreed = [normalised(frame) for frame in frames(sse_text("ask-stream.txt"))]

        # when
        streamed, _ = asked_stream(monkeypatch)

        # then
        assert [normalised(frame) for frame in frames(streamed)] == agreed, (
            "Chat2DB's stream changed (left: what it streams, right: contracts/chat2db/samples/ask-stream.txt). The "
            "Agora's browser transport reads these events: if the change is meant, update the sample and the Agora's "
            "side (chat2db/agora-side.test.ts) in the same commit."
        )

    def test_it_asks_its_model_for_a_streamed_chat_completion(self, monkeypatch):
        # given
        model_name = "letta:athena"

        # when
        _, asked = asked_stream(monkeypatch)

        # then
        assert [request["path"] for request in asked] == ["/v1/chat/completions"]
        assert asked[0]["body"]["stream"] is True
        assert asked[0]["body"]["model"] == model_name
        assert asked[0]["body"]["messages"][-1]["role"] == "user"
