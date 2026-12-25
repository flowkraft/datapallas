"use client";

import { useEffect } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { fetchSchema, fetchToldLinks } from "@/lib/rb-api";
import { linksIn } from "./told-links";
import type { SchemaInfo } from "./types";

const ASKED = new Map<string, Promise<void>>();

/** Reads the tables of a connection that are not known yet, and how people said they are linked. The server is asked once, however many parts of the page want to know. */
export async function readTables(connectionId: string): Promise<void> {
  const { schema } = useCanvasStore.getState();
  if (schema?.connectionId === connectionId && schema.info) return;
  if (!ASKED.has(connectionId)) {
    // Without the links the tables are there all the same.
    ASKED.set(connectionId, Promise.all([fetchSchema(connectionId).catch(() => null), fetchToldLinks(connectionId).then(linksIn, () => [])])
      .then(([info, links]) => {
        // Somebody went on to another connection meanwhile: its tables are the ones that count.
        if (useCanvasStore.getState().connectionId === connectionId) useCanvasStore.getState().setSchema(connectionId, info, links);
      })
      .finally(() => ASKED.delete(connectionId)));
  }
  await ASKED.get(connectionId);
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
    if (connectionId) void readTables(connectionId);
  }, [connectionId, isUnknown]);
  return connectionId ? schema : null;
}
