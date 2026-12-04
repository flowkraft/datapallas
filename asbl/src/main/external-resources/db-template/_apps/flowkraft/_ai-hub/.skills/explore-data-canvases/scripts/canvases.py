#!/usr/bin/env python3
"""Read, create and change the Data Canvases of /explore-data through the DataPallas backend's /api/canvases
(see ../SKILL.md). python3 standard library only. The skills' own machine token (agent-skills, REPORT_AUTHOR, which
DataPallas writes at its start) is read from its file and sent as X-API-Key; it is never printed."""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def base_url():
    return os.environ.get("DP_API_URL", "http://host.docker.internal:9090/api").rstrip("/")


def api_key():
    path = os.environ.get("DATAPALLAS_TOKEN_FILE", "/datapallas/config/_internal/tokens/agent-skills.txt")
    try:
        with open(path, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def call(method, path, body=None, timeout=60):
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    key = api_key()
    if key:
        headers["X-API-Key"] = key
    req = urllib.request.Request(base_url() + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = resp.read().decode("utf-8")
        return json.loads(text) if text.strip() else None


def one(canvas_id):
    return "/canvases/" + urllib.parse.quote(canvas_id, safe="")


def as_object(c):
    """The canvas with its state as JSON (the backend keeps it as JSON text)."""
    out = dict(c)
    try:
        out["state"] = json.loads(c.get("state") or "{}")
    except (TypeError, ValueError):
        pass
    return out


def summary(c):
    try:
        state = json.loads(c.get("state") or "{}")
    except (TypeError, ValueError):
        state = {}
    widgets = state.get("widgets") or []
    params = (state.get("parametersConfig") or {}).get("parameters") or []
    return {"id": c.get("id"), "name": c.get("name"), "connectionId": c.get("connectionId"),
            "widgets": [{"id": w.get("id"), "type": w.get("type")} for w in widgets],
            "parameters": [p.get("id") for p in params], "published": c.get("exportedReportCode")}


def check_state(state):
    """The canvas state as the page reads it: widgets (each with an id and a type) and parametersConfig.parameters."""
    if not isinstance(state, dict):
        return "state must be an object: {widgets: [...], parametersConfig: {parameters: [...]}, dashboardSettings?}"
    widgets = state.get("widgets")
    if not isinstance(widgets, list):
        return "state.widgets must be a list"
    ids = [w.get("id") for w in widgets if isinstance(w, dict)]
    if len(ids) != len(widgets) or not all(isinstance(i, str) and i for i in ids) or not all(isinstance(w.get("type"), str) for w in widgets):
        return "every widget needs an id and a type"
    if len(set(ids)) != len(ids):
        return "two widgets have the same id"
    if not isinstance((state.get("parametersConfig") or {}).get("parameters", []), list):
        return "state.parametersConfig.parameters must be a list"
    return None


def read_json(path):
    """A JSON file of mine; one that cannot be read is said as such, not as the backend being away."""
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except OSError as e:
        raise ValueError(f"cannot read {path}: {e.strerror}")


def changes(path):
    """The changes from a JSON file: any of name, description, connectionId, state (an object, sent as JSON text)."""
    body = read_json(path)
    if not isinstance(body, dict):
        raise ValueError("the file must hold a JSON object")
    out = {k: body[k] for k in ("name", "description", "connectionId", "state") if k in body}
    if not out:
        raise ValueError("nothing to change: give name, description, connectionId or state")
    if "state" in out:
        state = json.loads(out["state"]) if isinstance(out["state"], str) else out["state"]
        problem = check_state(state)
        if problem:
            raise ValueError(problem)
        out["state"] = json.dumps(state)
    return out


# What /cubes/{id}/sql reads of a cube widget's selection (the page's own call: generateCubeSql in lib/explore-data/rb-api.ts).
SELECTION_KEYS = (("dimensions", []), ("measures", []), ("segments", []), ("granularities", {}), ("filters", []), ("order", []),
                  ("limit", None))


def cube_selection(path):
    """A cube widget's selection from a JSON file: the cubeSelection itself, or a whole widget that has one."""
    body = read_json(path)
    if isinstance(body, dict) and isinstance(body.get("dataSource"), dict):
        body = (body["dataSource"].get("visualQuery") or {}).get("cubeSelection")
    if not isinstance(body, dict):
        raise ValueError("the file must hold a cubeSelection object, or a widget with one")
    return body


def main(argv=None):
    ap = argparse.ArgumentParser(description="The Data Canvases of /explore-data")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="the canvases, newest first")
    g = sub.add_parser("get", help="one canvas, its state as JSON")
    g.add_argument("id")
    g.add_argument("--out", help="write it to this file (to edit it, then `update --from`)")
    g.add_argument("--summary", action="store_true", help="only its widgets' ids and types and its parameters")
    c = sub.add_parser("create", help="a new canvas")
    c.add_argument("name")
    c.add_argument("--from", dest="src", help="a JSON file with description, connectionId, state")
    u = sub.add_parser("update", help="change a canvas: only what the file holds")
    u.add_argument("id")
    u.add_argument("--from", dest="src", required=True, help="a JSON file with name, description, connectionId, state")
    q = sub.add_parser("cube-sql", help="a cube widget's SQL (its dataSource.generatedSql), made by the backend from its selection")
    q.add_argument("cube_id")
    q.add_argument("--connection", required=True, help="the canvas's connectionId")
    q.add_argument("--selection", required=True, help="a JSON file: the widget's cubeSelection, or the widget")
    q.add_argument("--cube-name", help="a named cube of the cube's file (visualQuery.cubeName)")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "list":
            rows = call("GET", "/canvases") or []
            print(json.dumps([{k: r.get(k) for k in ("id", "name", "connectionId", "updatedAt", "exportedReportCode") if k in r} for r in rows], indent=2))
        elif a.cmd == "get":
            canvas = call("GET", one(a.id))
            out = summary(canvas) if a.summary else as_object(canvas)
            text = json.dumps(out, indent=2)
            if a.out:
                with open(a.out, "w", encoding="utf-8") as f:
                    f.write(text + "\n")
                print(f"Canvas {a.id} written to {a.out}")
            else:
                print(text)
        elif a.cmd == "create":
            body = changes(a.src) if a.src else {}
            body.pop("name", None)
            made = call("POST", "/canvases", {"name": a.name})
            if body:
                call("PUT", one(made["id"]), body)
            print(json.dumps({"id": made["id"], "name": a.name, "page": f"/explore-data/{made['id']}"}))
        elif a.cmd == "update":
            body = changes(a.src)
            call("PUT", one(a.id), body)
            print(json.dumps({"id": a.id, "changed": sorted(body)}))
        elif a.cmd == "cube-sql":
            sel = cube_selection(a.selection)
            body = {"connectionId": a.connection, **{k: sel.get(k, empty) for k, empty in SELECTION_KEYS}, "cubeName": a.cube_name}
            answer = call("POST", "/cubes/" + urllib.parse.quote(a.cube_id, safe="") + "/sql", body) or {}
            print(answer.get("sql", ""))
        return 0
    except ValueError as e:
        print(f"Not sent: {e}", file=sys.stderr)
        return 2
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:500]
        hint = {401: " (no valid API key: the installation's key file could not be read)", 403: " (refused: the canvases need a report author)",
                404: " (no such cube)" if a.cmd == "cube-sql" else " (no such canvas)"}.get(e.code, "")
        print(f"DataPallas answered {e.code}{hint}: {detail}", file=sys.stderr)
        return 1
    except (urllib.error.URLError, OSError) as e:
        print(f"Could not reach DataPallas at {base_url()}: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
