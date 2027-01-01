import { useEffect, useState } from "react";
import { ensureConnectionTypeLoaded, getConnectionType, hasConnectionType } from "@/lib/rb-api";

/**
 * The database behind a connection, once it is known. `isRead` false: nobody knows yet, and SQL written now would be written for the wrong
 * one. Without a connection, `isRead` says that the list of connections is read.
 */
export function useConnectionType(connectionId: string | null | undefined): { connectionType: string | null; isRead: boolean } {
  const [, setAnswered] = useState(0);
  const isRead = hasConnectionType(connectionId);
  useEffect(() => {
    if (isRead) return;
    let isHere = true;
    void ensureConnectionTypeLoaded(connectionId).then(() => { if (isHere) setAnswered((n) => n + 1); });
    return () => { isHere = false; };
  }, [connectionId, isRead]);
  return { connectionType: getConnectionType(connectionId), isRead };
}
