import { useEffect, useState } from "react";
import { ensureConnectionsLoaded, getConnectionType, hasConnectionsCached } from "@/lib/rb-api";

/**
 * The database behind a connection, once the list of connections is read. `isRead` false: nobody knows yet, and SQL written now would be
 * written for the wrong one.
 */
export function useConnectionType(connectionId: string | null | undefined): { connectionType: string | null; isRead: boolean } {
  const [isRead, setRead] = useState(hasConnectionsCached);
  useEffect(() => {
    if (isRead) return;
    let isHere = true;
    ensureConnectionsLoaded().finally(() => { if (isHere) setRead(hasConnectionsCached()); });
    return () => { isHere = false; };
  }, [isRead]);
  return { connectionType: getConnectionType(connectionId), isRead };
}
