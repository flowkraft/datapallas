#!/usr/bin/env python3
"""Send a message to a colleague agent, or ask how one is going (see ../SKILL.md). python3 standard library only."""
import argparse, json, os, sys, urllib.error, urllib.request


def url(op):
    # the key-proxy in my namespace: it names me by my Linux user and passes the message to the AI Hub
    return os.environ.get("A2A_URL", "http://127.0.0.1:8080/_a2a").rstrip("/") + "/" + op


def call(op, body):
    req = urllib.request.Request(url(op), data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read().decode("utf-8"))
        except Exception:
            j = {}
        err = j.get("error")
        return e.code, {"error": (err.get("message") if isinstance(err, dict) else err) or e.reason}
    except (urllib.error.URLError, OSError) as e:
        return 0, {"error": f"could not reach {url(op)}: {e}"}


def main():
    p = argparse.ArgumentParser(description="Messages between the AI Hub's agents")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("send", help="send one message to a colleague")
    s.add_argument("to", help="the colleague's key: athena, hephaestus, hermes, apollo, mnemosyne")
    s.add_argument("text", nargs="?", help="the message")
    s.add_argument("--file", help="read the message from this file")
    st = sub.add_parser("status", help="how a message is going")
    st.add_argument("id")
    a = p.parse_args()

    if a.cmd == "send":
        if bool(a.text) == bool(a.file):
            print("Give the message as text or with --file (one of them).", file=sys.stderr)
            return 2
        text = a.text
        if a.file:
            with open(a.file, encoding="utf-8") as f:
                text = f.read()
        code, out = call("send", {"to": a.to.strip().lower(), "text": text})
    else:
        code, out = call("status", {"id": a.id})

    if code in (401, 403):
        print(f"Refused ({code}): {out.get('error')}. This installation does not let me message colleagues: stop and tell the user.", file=sys.stderr)
        return 1
    if code < 200 or code >= 300:
        print(f"Not done ({code or 'no answer'}): {out.get('error')}", file=sys.stderr)
        return 1
    if a.cmd == "send":
        print(f"Sent: message {out.get('id')} is queued. {out.get('note', '')}".strip())
    else:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
