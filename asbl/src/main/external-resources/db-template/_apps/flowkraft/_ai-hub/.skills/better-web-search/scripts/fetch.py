#!/usr/bin/env python3
"""Fetch a web page as clean markdown through r.jina.ai (see ../SKILL.md). python3 only, no key."""
import argparse, sys, urllib.parse, urllib.request


def main():
    ap = argparse.ArgumentParser(description="Fetch a page as markdown (Jina reader).")
    ap.add_argument("url", help="http:// or https:// address of a public page")
    ap.add_argument("--max-chars", type=int, default=20000, help="cut the page here (default 20000)")
    ap.add_argument("--timeout", type=int, default=45)
    a = ap.parse_args()
    if urllib.parse.urlparse(a.url).scheme not in ("http", "https"):
        sys.exit("The address must start with http:// or https://")
    req = urllib.request.Request("https://r.jina.ai/" + a.url, headers={"User-Agent": "Mozilla/5.0 (better-web-search skill)"})
    try:
        with urllib.request.urlopen(req, timeout=a.timeout) as r:
            text = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        sys.exit(f"Could not fetch {a.url}: HTTP {e.code}")
    except Exception as e:
        sys.exit(f"Could not fetch {a.url}: {type(e).__name__}: {e}")
    if len(text) > a.max_chars:
        text = text[: a.max_chars] + f"\n\n[cut at {a.max_chars} characters of {len(text)}; raise --max-chars if I need more]"
    print(text)


if __name__ == "__main__":
    main()
