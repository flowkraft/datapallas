"""
The two checks Chat2DB applies before it runs something it was sent.

check_read_only(sql): the read-only rule of DataPallas's run-sql (bkend/server/.../AdHocSqlGuard.java), the same words
and calls refused, so a query that DataPallas would refuse is refused here too. Run before /api/sql; the read-only,
always rolled back transaction (chat2db._make_read_only, _query) stays behind it.

run_chart_code(code, names): runs the chart code the model wrote with the plotting libraries already given, an import
that knows only the plotting and data libraries, no file, process or interpreter built-ins (open, eval, exec,
__import__ of anything else), and refuses code that names a double-underscore attribute or a module such as os.
It is a lid, not a sandbox: see the docstring of run_chart_code for what it does not stop.
"""

import ast
import builtins
import re

# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------

FORBIDDEN_WORDS = {
    "INTO", "INSERT", "UPDATE", "DELETE", "MERGE", "UPSERT", "DROP", "ALTER", "CREATE", "TRUNCATE", "RENAME", "GRANT",
    "REVOKE", "COPY", "CALL", "EXEC", "EXECUTE", "ATTACH", "DETACH", "PRAGMA", "INSTALL", "LOAD", "VACUUM",
}
FORBIDDEN_CALLS = {
    "READ_CSV", "READ_CSV_AUTO", "READ_PARQUET", "READ_JSON", "READ_JSON_AUTO", "READ_JSON_OBJECTS", "READ_NDJSON",
    "READ_TEXT", "READ_BLOB", "READ_XLSX", "SNIFF_CSV", "GLOB", "PARQUET_SCAN", "PARQUET_METADATA", "PARQUET_SCHEMA",
    "PG_READ_FILE", "PG_READ_BINARY_FILE", "PG_LS_DIR", "LO_IMPORT", "LO_EXPORT", "DBLINK", "LOAD_FILE",
    "OPENROWSET", "OPENDATASOURCE", "OPENQUERY",
}
_WORD = re.compile(r"[A-Za-z_][A-Za-z_0-9]*")


def check_read_only(sql: str) -> None:
    """Raise ValueError unless sql is one SELECT or WITH statement with no writing word and no file-reading call."""
    if sql is None or not sql.strip():
        raise ValueError("Only a single SELECT/WITH query is allowed here (it was empty)")
    text = _blank_out_literals(sql).rstrip()
    if text.endswith(";"):
        text = text[:-1].rstrip()
    if ";" in text:
        raise ValueError("Only a single SELECT/WITH query is allowed here (found more than one statement)")
    head = re.sub(r"^[\s(]+", "", text)
    end = 0
    while end < len(head) and (head[end].isalnum() or head[end] == "_"):
        end += 1
    first = head[:end].upper()
    if first not in ("SELECT", "WITH"):
        raise ValueError(f"Only a single SELECT/WITH query is allowed here (it starts with {first or 'no keyword'})")
    for m in _WORD.finditer(text):
        word = m.group(0).upper()
        if word in FORBIDDEN_CALLS and _is_call(text, m.end()):
            raise ValueError(f"Reading files or other servers from SQL is not allowed here (found {m.group(0)})")
        if word in FORBIDDEN_WORDS:
            raise ValueError(f"Only a single SELECT/WITH query is allowed here (found {word}). "
                             "If that is a column or table name, put it in quotes.")


def _is_call(sql: str, after_word: int) -> bool:
    for c in sql[after_word:]:
        if c == "(":
            return True
        if not c.isspace():
            return False
    return False


def _blank_out_literals(sql: str) -> str:
    """Comments, quoted strings and names, ${..}/#{..} placeholders, :name parameters and [names] become one space."""
    out = []
    i, n = 0, len(sql)
    while i < n:
        c = sql[i]
        if c == "-" and i + 1 < n and sql[i + 1] == "-":
            end = sql.find("\n", i)
            i = n if end < 0 else end
            out.append(" ")
        elif c == "/" and i + 1 < n and sql[i + 1] == "*":
            end = sql.find("*/", i + 2)
            i = n if end < 0 else end + 2
            out.append(" ")
        elif c in ("'", '"', "`"):
            j = i + 1
            while j < n:
                if sql[j] == c:
                    if j + 1 < n and sql[j + 1] == c:
                        j += 2
                    else:
                        break
                else:
                    j += 1
            i = j + 1 if j < n else n
            out.append(" ")
        elif c in ("$", "#") and i + 1 < n and sql[i + 1] == "{":
            end = sql.find("}", i + 2)
            i = n if end < 0 else end + 1
            out.append(" ")
        elif c == ":" and i + 1 < n and sql[i + 1].isalpha() and (i == 0 or sql[i - 1] != ":"):
            j = i + 1
            while j < n and (sql[j].isalnum() or sql[j] == "_"):
                j += 1
            i = j
            out.append(" ")
        elif c == "[":
            end = sql.find("]", i)
            i = n if end < 0 else end + 1
            out.append(" ")
        else:
            out.append(c)
            i += 1
    return "".join(out)


# ---------------------------------------------------------------------------
# Chart code
# ---------------------------------------------------------------------------

# Top-level packages the chart code may import (they are also given ready-made: df, pd, plt, sns, px, go).
ALLOWED_IMPORTS = {
    "matplotlib", "seaborn", "plotly", "pandas", "numpy", "math", "statistics", "datetime", "decimal", "collections",
    "itertools", "functools", "textwrap", "string", "re", "json",
}
_REMOVED_BUILTINS = {
    "open", "eval", "exec", "compile", "input", "breakpoint", "help", "exit", "quit", "globals", "locals", "vars",
    "getattr", "setattr", "delattr", "memoryview", "__import__", "__loader__", "__spec__", "__build_class__",
}
# Names that lead out of the plotting libraries to the system, refused as names and as attributes.
_REFUSED_NAMES = {
    "os", "sys", "subprocess", "shutil", "socket", "ctypes", "importlib", "builtins", "pathlib", "io", "posix", "nt",
    "pty", "signal", "multiprocessing", "threading", "pickle", "marshal", "system", "popen", "spawnv", "execv",
}


def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level != 0 or name.split(".")[0] not in ALLOWED_IMPORTS:
        raise ImportError(f"chart code may import only {', '.join(sorted(ALLOWED_IMPORTS))} (not {name})")
    return builtins.__import__(name, globals, locals, fromlist, level)


def _refusal(code: str):
    """Why this code is refused, or None."""
    tree = ast.parse(code, mode="exec")
    for node in ast.walk(tree):
        names = []
        if isinstance(node, ast.Attribute):
            names = [node.attr]
        elif isinstance(node, ast.Name):
            names = [node.id]
        elif isinstance(node, ast.alias):
            names = node.name.split(".") + ([node.asname] if node.asname else [])
        elif isinstance(node, ast.ImportFrom) and node.module:
            names = node.module.split(".")
        for name in names:
            if name.startswith("__") or name in _REFUSED_NAMES:
                return f"chart code may not use {name}"
    return None


def run_chart_code(code: str, names: dict) -> None:
    """Run the model's chart code with `names` (df, pd, plt, ...) and the lid described above; raise on refusal.

    What the lid does not stop (it is not a sandbox; the code runs in this service's process, as its user):
    - functions of the allowed libraries that read or write files or the network (pd.read_csv on a path or URL,
      df.to_csv, plt.savefig to a path), as the service's user, which mounts the install read-only;
    - a way out through an allowed library's own objects that names neither a refused name nor a dunder;
    - code that runs long or takes much memory (no time limit: a thread cannot be stopped).
    """
    why = _refusal(code)
    if why:
        raise PermissionError(why)
    safe_builtins = {k: v for k, v in vars(builtins).items() if k not in _REMOVED_BUILTINS}
    safe_builtins["__import__"] = _safe_import
    namespace = dict(names)
    namespace["__builtins__"] = safe_builtins
    exec(compile(code, "<chart code>", "exec"), namespace)
