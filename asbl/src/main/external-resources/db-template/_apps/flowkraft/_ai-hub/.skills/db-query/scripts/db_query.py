#!/usr/bin/env python3
"""Run a READ-ONLY SQL query through the AI Hub's Chat2DB engine (see ../SKILL.md). python3 standard library only."""
import argparse, csv, io, json, os, re, sys, urllib.error, urllib.request

# Today's read-only check, unchanged from the old db_query tool.
DANGEROUS = [r"\bDELETE\b", r"\bDROP\b", r"\bTRUNCATE\b", r"\bUPDATE\b", r"\bALTER\b", r"\bINSERT\b",
             r"\bCREATE\b", r"\bGRANT\b", r"\bREVOKE\b", r"\bEXEC\b", r"\bEXECUTE\b"]


def blocked(sql):
    for p in DANGEROUS:
        if re.search(p, sql, re.IGNORECASE):
            return p[2:-2]
    return None


def base_url():
    return os.environ.get("CHAT2DB_URL", "http://flowkraft-ai-hub-chat2db:8888").rstrip("/")


def call(path, body=None, timeout=60):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(base_url() + path, data=data, headers={"Content-Type": "application/json"},
                                 method="GET" if body is None else "POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def render(data, fmt, max_rows):
    columns = list(data[0].keys()) if data else []
    if not columns:
        return "Query executed successfully (no results returned)."
    rows = [[row.get(c) for c in columns] for row in data]
    truncated = len(rows) > max_rows
    rows = rows[:max_rows]
    note = f"[Showing {max_rows} of {len(data)} rows. Use --max-rows to see more.]" if truncated else ""
    if fmt == "json":
        out = json.dumps([dict(zip(columns, r)) for r in rows], indent=2, default=str)
        return out + ("\n\n" + note if note else "")
    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(columns)
        w.writerows(rows)
        return buf.getvalue() + (note + "\n" if note else "")
    try:
        from tabulate import tabulate
        out = tabulate(rows, headers=columns, tablefmt="simple")
    except ImportError:
        lines = [" | ".join(str(c) for c in columns), "-+-".join("-" * max(len(str(c)), 5) for c in columns)]
        lines += [" | ".join(str(v) for v in r) for r in rows]
        out = "\n".join(lines)
    return f"{out}\n\n{len(rows)}{'+ (truncated)' if truncated else ''} row(s)" + ("\n" + note if note else "")


def main(argv=None):
    ap = argparse.ArgumentParser(description="READ-ONLY SQL through Chat2DB.")
    ap.add_argument("connection_code", nargs="?", default=None, help='connection code ("" = the only connected one)')
    ap.add_argument("sql", nargs="?", default=None, help="a SELECT query")
    ap.add_argument("--list", action="store_true", help="list the connection codes Chat2DB has connected")
    ap.add_argument("--format", choices=["table", "json", "csv"], default="table")
    ap.add_argument("--max-rows", type=int, default=50)
    a = ap.parse_args(argv)
    try:
        if a.list:
            codes = call("/api/health", timeout=15).get("connections") or []
            print("\n".join(codes) if codes else "No database is connected in Chat2DB (the user connects one on /chat2db).")
            return 0
        if a.connection_code is None or a.sql is None:
            ap.error("give a connection code and a query, or --list")
        word = blocked(a.sql)
        if word:
            print(f"BLOCKED: destructive SQL detected ({word}). This skill is READ-ONLY: only SELECT queries.", file=sys.stderr)
            return 2
        payload = call("/api/sql", {"query": a.sql, "connection_code": a.connection_code})
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read().decode("utf-8")).get("detail")
        except Exception:
            detail = str(e)
        if e.code == 400:
            print(f"Chat2DB cannot run it on '{a.connection_code}': {detail} (connect the database on /chat2db first)", file=sys.stderr)
        else:
            print(f"Query failed (HTTP {e.code}): {detail}", file=sys.stderr)
        return 1
    except (urllib.error.URLError, OSError) as e:
        print(f"Could not reach the Chat2DB engine at {base_url()}: {e}", file=sys.stderr)
        return 1
    print(render(payload.get("data") or [], a.format, a.max_rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
