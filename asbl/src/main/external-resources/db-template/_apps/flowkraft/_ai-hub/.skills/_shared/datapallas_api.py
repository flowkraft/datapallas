"""How a skill's script calls DataPallas, written once for every skill that does (python3 standard library only).

The address is DP_API_URL, the backend as the agents' container reaches it. The credential is the agents' skills' own
machine token (agent-skills, REPORT_AUTHOR), which DataPallas writes at each start to the file DATAPALLAS_TOKEN_FILE
names; it is sent as X-API-Key and never printed. A skill's script loads this file with `shared_helper()` (see
explore-data-canvases/scripts/canvases.py): skills reach an agent one folder at a time, so the helper is found in the
.skills folder of the installation the agents' container mounts."""
import json
import os
import urllib.request

TOKEN_FILE = "/datapallas/config/_internal/tokens/agent-skills.txt"


def base_url():
    return os.environ.get("DP_API_URL", "http://host.docker.internal:9090/api").rstrip("/")


def token():
    path = os.environ.get("DATAPALLAS_TOKEN_FILE", TOKEN_FILE)
    try:
        with open(path, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def call(method, path, body=None, timeout=60):
    """The answer of one call, read as JSON (None for an empty answer). Raises urllib's HTTPError or URLError."""
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    sent = token()
    if sent:
        headers["X-API-Key"] = sent
    req = urllib.request.Request(base_url() + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = resp.read().decode("utf-8")
        return json.loads(text) if text.strip() else None


def refusal(e, hints=None):
    """What DataPallas answered, for the agent to read: the status, a hint for it, and the answer's own words."""
    detail = e.read().decode("utf-8", "replace")[:500]
    hint = {401: " (no valid token: the skills' token file could not be read)", **(hints or {})}.get(e.code, "")
    return f"DataPallas answered {e.code}{hint}: {detail}"


def unreachable(e):
    return f"Could not reach DataPallas at {base_url()}: {e}"
