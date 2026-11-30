"use client";

import { useMemo, type CSSProperties, type Ref } from "react";
import { jsonError, paintJson, type Piece } from "@/lib/prompts/jsonPaint";

/*
 * A small JSON editor with no library: the coloured text (jsonPaint.ts) under a see-through textarea, both in one scroll box with the same font,
 * size and wrapping, so what is typed is what is coloured. The line with a JSON syntax error gets a red band.
 */
const FONT: CSSProperties = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 12.5, lineHeight: "19px", padding: ".5rem .6rem", margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", tabSize: 2, border: 0 };
const INK: Record<Piece["kind"], string | undefined> = { key: "#79c0ff", string: "#a5d6ff", number: "#ffa657", literal: "#ff7b72", plain: undefined };

const painted = (line: string) => paintJson(line).map((p, i) => (INK[p.kind] ? <span key={i} style={{ color: INK[p.kind] }}>{p.text}</span> : p.text));

export function JsonEditor({ value, onChange, height, boxRef, testId = "prompts-doc", label = "The prompts file (JSON)" }:
  { value: string; onChange: (text: string) => void; height: string; boxRef?: Ref<HTMLTextAreaElement>; testId?: string; label?: string }) {
  const err = useMemo(() => jsonError(value), [value]);
  const lines = useMemo(() => value.split("\n").map((l, i, all) => {
    const nl = i < all.length - 1 ? "\n" : "";
    return i + 1 === err?.line
      ? <span key={i} data-testid="json-error-line" title={err.message} style={{ background: "rgba(218, 54, 51, .45)" }}>{painted(l)}{nl}</span>
      : <span key={i}>{painted(l)}{nl}</span>;
  }), [value, err]);
  return (
    <div style={{ height, overflowY: "auto", background: "#0d1117", color: "#e6edf3", borderRadius: ".375rem" }}>
      <div style={{ position: "relative", minHeight: "100%" }}>
        <pre aria-hidden style={{ ...FONT, color: "inherit", background: "transparent" }}>{lines}{"\n"}</pre>
        <textarea ref={boxRef} data-testid={testId} aria-label={label} spellCheck={false} autoCapitalize="off" autoComplete="off" value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); document.execCommand("insertText", false, "  "); } }} // Tab indents (and stays undoable)
          style={{ ...FONT, position: "absolute", inset: 0, width: "100%", height: "100%", outline: "none", resize: "none", overflow: "hidden", background: "transparent", color: "transparent", caretColor: "#e6edf3" }} />
      </div>
    </div>
  );
}
