#!/usr/bin/env python3
"""Web search through public SearX instances, read as markdown via r.jina.ai (see ../SKILL.md). python3 only, no key."""
import argparse, sys, urllib.parse, urllib.request

# Tried in this order until one gives results (the same three instances as the old better_web_search tool)
INSTANCES = ["https://search.inetol.net", "https://paulgo.io", "https://search.rhscz.eu"]


def get(url, timeout):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (better-web-search skill)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode("utf-8", "replace")


def main():
    ap = argparse.ArgumentParser(description="Search the web (SearX via Jina).")
    ap.add_argument("query", nargs="+", help="what to search for")
    ap.add_argument("--max-chars", type=int, default=12000, help="cut the answer here (default 12000)")
    ap.add_argument("--timeout", type=int, default=30)
    a = ap.parse_args()
    # r.jina.ai takes the whole address as its path and decodes it once, so the query is encoded twice (otherwise & and # cut it short)
    q = urllib.parse.quote(urllib.parse.quote_plus(" ".join(a.query)), safe="")
    errors = []
    for inst in INSTANCES:
        try:
            status, text = get(f"https://r.jina.ai/{inst}/search?q={q}", a.timeout)
            if status == 200 and "### [" in text:  # a result heading with its link
                if len(text) > a.max_chars:
                    text = text[: a.max_chars] + f"\n\n[cut at {a.max_chars} characters; search again with more specific words]"
                print(f"[results from {inst}]\n{text}")
                return
            errors.append(f"{inst}: no results (HTTP {status})")
        except Exception as e:
            errors.append(f"{inst}: {type(e).__name__}: {e}")
    sys.exit("All instances failed:\n" + "\n".join(errors))


if __name__ == "__main__":
    main()
