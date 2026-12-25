#!/usr/bin/env python3
"""Read, create and change the Data Canvases of /explore-data through the DataPallas backend's /api/canvases, and read
the prompts of its "Hey AI, Help Me..." buttons (see ../SKILL.md). python3 standard library only. It calls DataPallas through the skills' shared helper
(.skills/_shared/datapallas_api.py), with the skills' own machine token, which is never printed."""
import argparse
import importlib.util
import json
import os
import sys
import urllib.error
import urllib.parse

SHARED = "datapallas_api.py"


def shared_helper():
    """The skills' one client of DataPallas: beside this skill in the .skills folder, else in the installation the
    agents' container mounts (an agent holds each of its skills as a folder of its own)."""
    here = os.path.dirname(os.path.abspath(__file__))
    for folder in (os.path.join(here, "..", "..", "_shared"), "/datapallas/_apps/flowkraft/agora/.skills/_shared"):
        path = os.path.join(folder, SHARED)
        if os.path.isfile(path):
            spec = importlib.util.spec_from_file_location("datapallas_api", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            return module
    raise SystemExit(f"The skills' {SHARED} is missing from .skills/_shared: the Agora's files are incomplete.")


dp = shared_helper()
call = dp.call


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
    for widget in widgets:
        problem = check_linked((widget.get("dataSource") or {}).get("visualQuery") or {})
        if problem:
            return f"widget {widget['id']}: {problem}"
    return None


def is_text(value):
    return isinstance(value, str) and value.strip() != ""


def check_way(way):
    """What is wrong with the way from a question's table to a linked one: a list of steps, each {from, table, key}."""
    if not isinstance(way, list) or not way:
        return "it needs its way: the tables from the question's own to the one that has the column, each {from, table, key}"
    for step in way:
        if not isinstance(step, dict) or not is_text(step.get("table")):
            return "each step of its way needs the table it leads to"
        pair = (step.get("from"), step.get("key"))
        if not all(isinstance(names, list) and names and all(is_text(n) for n in names) for names in pair) or len(pair[0]) != len(pair[1]):
            return f"the step to {step['table']} needs from and key: two lists of columns, as many in one as in the other"
    return None


def check_linked(query):
    """What is wrong with the columns of linked tables in a question of the Data tab (LinkedColumn in the canvas's own
    source, lib/explore-data/linked-columns.ts)."""
    linked = query.get("linked")
    if linked is None:
        return None
    if not isinstance(linked, list):
        return "visualQuery.linked must be a list"
    tables = {}
    for one in linked:
        if not isinstance(one, dict) or not is_text(one.get("name")) or not is_text(one.get("column")):
            return "each linked column needs a name (what the question calls it) and a column (what its own table calls it)"
        problem = check_way(one.get("way"))
        if problem:
            return f"the linked column {one['name']}: {problem}"
        if one["name"] in tables:
            return f"two linked columns are called {one['name']}"
        tables[one["name"]] = one["way"][-1]["table"]
    for calculated in query.get("summarize") or []:
        function, field = str(calculated.get("aggregation") or "").upper(), calculated.get("field")
        if function in ("SUM", "AVG", "MEDIAN") and field in tables:
            return (f"{function} of {field} would be wrong: several rows of {query.get('table')} share one row of {tables[field]}, "
                    f"and each would count it again. Ask {tables[field]} for it, or take MAX or MIN")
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


# What /cubes/{id}/sql reads of a cube widget's selection (the page's own call: generateCubeSql in lib/rb-api.ts).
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
    p = sub.add_parser("prompt", help="the text behind a \"Hey AI, Help Me...\" button: how that code is written, with an example")
    p.add_argument("prompt_id", help="as lib/explore-data/ai-prompt-builder.ts names it, such as WIDGET_OWN_HTML")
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
        elif a.cmd == "prompt":
            print(call("GET", "/system/ai-prompts/" + urllib.parse.quote(a.prompt_id, safe=""))["promptText"])
        return 0
    except ValueError as e:
        print(f"Not sent: {e}", file=sys.stderr)
        return 2
    except urllib.error.HTTPError as e:
        print(dp.refusal(e, {403: " (refused: the canvases need a report author)",
                             404: {"cube-sql": " (no such cube)", "prompt": " (no such prompt)"}.get(a.cmd, " (no such canvas)")}), file=sys.stderr)
        return 1
    except (urllib.error.URLError, OSError) as e:
        print(dp.unreachable(e), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
