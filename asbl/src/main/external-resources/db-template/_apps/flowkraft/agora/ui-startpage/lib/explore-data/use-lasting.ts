"use client";

import { useEffect, useState } from "react";

/** True once something has gone on for so long. What is over before is nothing to talk about: a line that comes and goes at once is only
 *  a jump. */
export function useLasting(is: boolean, ms: number): boolean {
  const [lasts, setLasts] = useState(false);
  useEffect(() => {
    if (!is) { setLasts(false); return; }
    const then = setTimeout(() => setLasts(true), ms);
    return () => clearTimeout(then);
  }, [is, ms]);
  return is && lasts;
}
