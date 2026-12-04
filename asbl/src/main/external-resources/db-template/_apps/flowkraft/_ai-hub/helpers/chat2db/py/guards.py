"""
The check Chat2DB applies before it runs something it was sent: the chart code its model wrote. (The SQL it is sent
runs through DataPallas, whose read-only rule refuses anything else: datapallas.run_sql.)

run_chart_code(code, names): runs the chart code the model wrote with the plotting libraries already given, an import
that knows only the plotting and data libraries, no file, process or interpreter built-ins (open, eval, exec,
__import__ of anything else), and refuses code that names a double-underscore attribute or a module such as os.
It is a lid, not a sandbox: see the docstring of run_chart_code for what it does not stop.
"""

import ast
import builtins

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
