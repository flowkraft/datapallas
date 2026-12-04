"""The agents' skill scripts that call DataPallas or the agents (_ai-hub/.skills: canvases.py, db_query.py, a2a.py),
each run as an agent runs it, every URL it calls checked against the contract of the API it calls: the started
server's (rest/endpoints.txt), Chat2DB's (chat2db/routes.txt) or the key-proxy's doors to the Agora
(other/key-proxy.txt, written here from the key-proxy's and the Agora's sources). canvases.py runs against the started
server; Chat2DB and the key-proxy are stubs on 127.0.0.1 here (their own tests run them)."""

import importlib.util
import json
import re
import sys
import threading
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from common.server import started_server

MODULE = Path(__file__).resolve().parents[4]
CONTRACTS = MODULE / "contracts"
AI_HUB = MODULE.parents[1] / "asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub"
KEY_PROXY = AI_HUB / "helpers/key-proxy/server.js"
A2A_ROUTE = AI_HUB / "ui-startpage/app/api/a2a-agent/route.ts"


def contract_lines(name: str) -> list:
    text = (CONTRACTS / name).read_text(encoding="utf-8")
    return [line.rstrip() for line in text.splitlines() if line.strip() and not line.startswith("#")]


def skill(folder: str, script: str):
    """A skill script as a module, loaded from its file (its folder's name is not a Python name)."""
    spec = importlib.util.spec_from_file_location(script, AI_HUB / ".skills" / folder / "scripts" / f"{script}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def matches(template: str, path: str) -> bool:
    """A path against a contract's path: `{name}` and `<name>` stand for one segment."""
    pattern = re.sub(r"\\\{[^/]+?\\\}|<[^/>]+>", "[^/]+", re.escape(template).replace(r"\<", "<").replace(r"\>", ">"))
    return re.fullmatch(pattern, path) is not None


def unlisted(calls: list, listed: list) -> list:
    """The calls (`METHOD /path`) that match no `METHOD /path` of a contract (ANY matches every method)."""
    routes = [line.split(" | ")[0].split(" ", 1) for line in listed if re.match(r"[A-Z|]+ /", line)]

    def found(call):
        method, path = call.split(" ", 1)
        return any(method in methods.split("|") + ["ANY"] and matches(template, path) for methods, template in routes)
    return [call for call in calls if not found(call)]


@pytest.fixture
def sent(monkeypatch) -> list:
    """Every request the scripts send, noted on its way out (the request itself still goes)."""
    noted = []
    send = urllib.request.urlopen

    def noting(request, *args, **kwargs):
        noted.append({"method": request.get_method(), "url": request.full_url,
                      "body": json.loads(request.data) if request.data else None})
        return send(request, *args, **kwargs)

    monkeypatch.setattr(urllib.request, "urlopen", noting)
    return noted


class Stub:
    """Another service as a stub on 127.0.0.1: answers each `METHOD /path` with a fixed status and JSON."""

    def __init__(self, answers: dict):
        class Handler(BaseHTTPRequestHandler):
            def answer(self):
                self.rfile.read(int(self.headers.get("Content-Length", 0)))
                status, body = answers.get(f"{self.command} {self.path}", (404, {"error": "no such route"}))
                data = json.dumps(body).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_GET = do_POST = answer

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base_url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def close(self):
        self.server.shutdown()


@pytest.fixture
def stub():
    started = []

    def start(answers: dict) -> Stub:
        started.append(Stub(answers))
        return started[-1]

    yield start
    for one in started:
        one.close()


def calls_to(sent: list, base_url: str) -> list:
    """The `METHOD /path` of the requests sent to one base URL, in order."""
    return [f"{one['method']} {urlsplit(one['url']).path}" for one in sent if one["url"].startswith(base_url)]


# ---------------------------------------------------------------- the key-proxy's doors to the Agora


def key_proxy_lines() -> list:
    """The key-proxy's own doors (helpers/key-proxy/server.js, handleHttp): `METHODS /path`, the methods from the door's
    own check or its handler's (ANY when neither checks), and for /_a2a/<op> the ops the Agora's /api/a2a-agent takes."""
    source = KEY_PROXY.read_text(encoding="utf-8")

    def body_of(function: str) -> str:
        start = source.index(f"\nfunction {function}(")
        return source[start:source.index("\nfunction ", start + 1)]

    lines = []
    for door in body_of("handleHttp").splitlines():
        paths = re.findall(r"(?:bare|req\.url) === '([^']+)'", door)
        paths += [prefix + "<op>" for prefix in re.findall(r"bare\.startsWith\('([^']+)'\)", door)]
        if not paths:
            continue
        handler = re.search(r"return (\w+)\(", door)
        checked = re.findall(r"req\.method [!=]== '(\w+)'", door)
        if not checked and handler and f"\nfunction {handler.group(1)}(" in source:
            checked = re.findall(r"req\.method [!=]== '(\w+)'", body_of(handler.group(1)))
        methods = "|".join(sorted(set(checked))) or "ANY"
        for path in paths:
            line = f"{methods} {path}"
            if path.endswith("<op>"):
                ops = re.findall(r"b\?\.op === '(\w+)'", A2A_ROUTE.read_text(encoding="utf-8"))
                line += f" | ops: {', '.join(ops)} (the Agora's POST /api/a2a-agent)"
            lines.append(line)
    return sorted(lines)


def key_proxy_doors() -> list:
    """other/key-proxy.txt as `METHOD /path` lines, one per method, an op in place of <op>."""
    doors = []
    for line in contract_lines("other/key-proxy.txt"):
        methods, path = line.split(" | ")[0].split(" ", 1)
        ops = re.search(r"ops: ([\w, ]+)", line)
        for method in methods.split("|"):
            for op in ([one.strip() for one in ops.group(1).split(",")] if ops else [None]):
                doors.append(f"{method} {path.replace('<op>', op) if op else path}")
    return doors


class TestTheKeyProxysDoorsToTheAgora:
    def test_they_are_as_other_key_proxy_txt_writes_them(self):
        # given
        written = contract_lines("other/key-proxy.txt")

        # when
        doors = key_proxy_lines()

        # then
        assert doors == written, (
            "The key-proxy's doors changed (left: helpers/key-proxy/server.js and the Agora's /api/a2a-agent, right: "
            "contracts/other/key-proxy.txt). The agents' skills call them: update the skills and the file in the same "
            "commit."
        )


# ---------------------------------------------------------------- the skills


class TestTheCanvasesSkillAgainstTheStartedServer:
    def test_it_creates_reads_and_changes_a_canvas_through_endpoints_the_server_has(self, sent, monkeypatch, tmp_path, capsys):
        # given: a machine token with the skills' role (REPORT_AUTHOR) in its file, as the Agora's container has its own
        server = started_server()
        installation = {"X-API-Key": server["apiKey"], "Content-Type": "application/json"}
        name = f"canvases-skill-{uuid.uuid4().hex[:8]}"
        issued = json.load(urllib.request.urlopen(urllib.request.Request(
            f"{server['baseUrl']}/api/iam/tokens", data=json.dumps({"name": name, "role": "REPORT_AUTHOR"}).encode(),
            headers=installation, method="POST")))
        (tmp_path / "token.txt").write_text(issued["token"], encoding="utf-8")
        monkeypatch.setenv("DP_API_URL", f"{server['baseUrl']}/api")
        monkeypatch.setenv("DATAPALLAS_TOKEN_FILE", str(tmp_path / "token.txt"))
        (tmp_path / "changes.json").write_text(json.dumps({"description": "Made by the skill",
                                                           "state": {"widgets": [], "parametersConfig": {"parameters": []}}}))
        (tmp_path / "selection.json").write_text(json.dumps({"dimensions": ["Customers.Country"], "measures": []}))
        canvases = skill("explore-data-canvases", "canvases")

        # when
        assert canvases.main(["create", "Skill canvas", "--from", str(tmp_path / "changes.json")]) == 0
        made = json.loads(capsys.readouterr().out)
        exit_codes = [
            canvases.main(["list"]),
            canvases.main(["get", made["id"], "--summary"]),
            canvases.main(["update", made["id"], "--from", str(tmp_path / "changes.json")]),
        ]
        canvases.main(["cube-sql", "no-such-cube", "--connection", "x", "--selection", str(tmp_path / "selection.json")])
        urllib.request.urlopen(urllib.request.Request(f"{server['baseUrl']}/api/canvases/{made['id']}",
                                                      headers=installation, method="DELETE"))
        urllib.request.urlopen(urllib.request.Request(f"{server['baseUrl']}/api/iam/tokens/{name}",
                                                      headers=installation, method="DELETE"))

        # then
        assert exit_codes == [0, 0, 0]
        called = calls_to(sent, server["baseUrl"])
        assert "POST /api/cubes/no-such-cube/sql" in called
        assert unlisted(called, contract_lines("rest/endpoints.txt")) == [], (
            "canvases.py calls a URL the server does not have (contracts/rest/endpoints.txt): change the skill with "
            "the server, in the same commit."
        )


class TestTheDbQuerySkillAgainstChat2DB:
    def test_it_lists_runs_sql_and_runs_a_private_query_through_routes_chat2db_and_the_key_proxy_have(self, sent, stub, monkeypatch):
        # given
        chat2db = stub({"GET /api/health": (200, {"status": "ok", "connected": True, "connectionIds": ["northwind"]}),
                        "POST /api/sql": (200, {"data": [{"answer": 1}], "totalRows": 1, "executionTimeMs": 3,
                                                "truncated": False})})
        key_proxy = stub({"POST /_private-query": (200, {"ok": True, "rows": 1, "columns": ["answer"]})})
        monkeypatch.setenv("CHAT2DB_URL", chat2db.base_url)
        monkeypatch.setenv("PRIVATE_QUERY_URL", f"{key_proxy.base_url}/_private-query")
        db_query = skill("db-query", "db_query")

        # when
        exit_codes = [
            db_query.main(["--list"]),
            db_query.main(["northwind", "SELECT 1 AS answer"]),
            db_query.main(["northwind", "SELECT 1 AS answer", "--private", "Answers"]),
        ]

        # then
        assert exit_codes == [0, 0, 0]
        assert calls_to(sent, chat2db.base_url) == ["GET /api/health", "POST /api/sql"]
        assert unlisted(calls_to(sent, chat2db.base_url), contract_lines("chat2db/routes.txt")) == []
        fields = {line.split(" | ")[0].split(".", 1)[1] for line in contract_lines("chat2db/routes.txt")
                  if line.startswith("SqlRequest.")}
        sql_body = next(one["body"] for one in sent if one["url"].endswith("/api/sql"))
        assert set(sql_body) <= fields, f"db_query.py sends {sorted(sql_body)}; Chat2DB's SqlRequest has {sorted(fields)}"
        assert unlisted(calls_to(sent, key_proxy.base_url), key_proxy_doors()) == []


class TestTheAgentToAgentSkillAgainstTheKeyProxy:
    def test_it_sends_a_message_and_asks_how_it_is_going_through_doors_the_key_proxy_has(self, sent, stub, monkeypatch, capsys):
        # given
        key_proxy = stub({"POST /_a2a/send": (202, {"id": "m-1", "status": "queued", "note": ""}),
                          "POST /_a2a/status": (200, {"id": "m-1", "status": "answered"})})
        monkeypatch.setenv("A2A_URL", f"{key_proxy.base_url}/_a2a")
        a2a = skill("agent2agent-communication", "a2a")

        # when
        exit_codes = []
        for argv in (["a2a.py", "send", "hermes", "Hello"], ["a2a.py", "status", "m-1"]):
            monkeypatch.setattr(sys, "argv", argv)
            exit_codes.append(a2a.main())

        # then
        assert exit_codes == [0, 0], capsys.readouterr().err
        assert calls_to(sent, key_proxy.base_url) == ["POST /_a2a/send", "POST /_a2a/status"]
        assert unlisted(calls_to(sent, key_proxy.base_url), key_proxy_doors()) == []
        read = set(re.findall(r"\bb\.(\w+)", A2A_ROUTE.read_text(encoding="utf-8")))
        bodies = [set(one["body"]) for one in sent]
        assert all(body <= read for body in bodies), f"a2a.py sends {bodies}; the Agora's /api/a2a-agent reads {sorted(read)}"
