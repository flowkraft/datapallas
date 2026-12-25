"use client";

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { fetchCubes, type CubeInfo } from "@/lib/rb-api";

/** The cubes of all connections; undefined as long as nobody knows them. */
const useAllCubes = create<{ cubes?: CubeInfo[] }>()(() => ({}));
let asked: Promise<void> | undefined;

/** Reads the cubes, also those that were made since. The server is asked once, however many parts of the page want to know. */
export function readCubes(): Promise<void> {
  asked ??= fetchCubes()
    // Without them the tables are still there to be picked.
    .catch(() => useAllCubes.getState().cubes ?? [])
    .then((cubes) => useAllCubes.setState({ cubes }))
    .finally(() => { asked = undefined; });
  return asked;
}

/** The cubes of a connection; undefined while they are being read. */
export function useCubes(connectionId: string | null): CubeInfo[] | undefined {
  const all = useAllCubes((s) => s.cubes);
  useEffect(() => { if (!useAllCubes.getState().cubes) void readCubes(); }, []);
  return useMemo(() => all?.filter((c) => c.connectionId === connectionId), [all, connectionId]);
}
