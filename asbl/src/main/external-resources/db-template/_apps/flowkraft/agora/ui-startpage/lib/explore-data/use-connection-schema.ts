"use client";

import { useEffect } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { fetchSchema } from "@/lib/rb-api";
import type { SchemaInfo } from "./types";

const ASKED = new Map<string, Promise<void>>();

/** Asks the server once, however many parts of the page want to know. */
function load(connectionId: string): Promise<void> {
  let asked = ASKED.get(connectionId);
  if (!asked) {
    asked = fetchSchema(connectionId)
      .catch(() => null)
      .then((info) => useCanvasStore.getState().setSchema(connectionId, info))
      .finally(() => ASKED.delete(connectionId));
    ASKED.set(connectionId, asked);
  }
  return asked;
}

/** Reads the tables anew: a question failed, and one of them may have changed since. What cannot be read now is as it was. */
export async function readTablesAgain(connectionId: string): Promise<void> {
  const info = await fetchSchema(connectionId).catch(() => null);
  const { connectionId: now, schema, setSchema } = useCanvasStore.getState();
  if (info && now === connectionId && JSON.stringify(info) !== JSON.stringify(schema?.info)) setSchema(connectionId, info);
}

/**
 * The tables of the canvas' connection, with their columns: read once per canvas, for the list on the left, the query
 * builder, the panel and the widgets. undefined while they are being read, null when the server could not say.
 */
export function useConnectionSchema(): SchemaInfo | null | undefined {
  const connectionId = useCanvasStore((s) => s.connectionId);
  const schema = useCanvasStore((s) => (s.schema && s.schema.connectionId === s.connectionId ? s.schema.info : undefined));
  const isUnknown = schema === undefined;
  useEffect(() => {
    // What could not be read is asked again by the next part of the page that opens.
    if (connectionId && !useCanvasStore.getState().schema?.info) void load(connectionId);
  }, [connectionId, isUnknown]);
  return connectionId ? schema : null;
}
