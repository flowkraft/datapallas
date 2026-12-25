"use client";

import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { fetchCube, fetchCubes, parseCubeDsl, type CubeInfo } from "@/lib/rb-api";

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

/** The file of a cube, read: it can hold several, and the name says which one is meant. */
export interface CubeFile { config: unknown; name: string }

export async function readCubeFile(cubeId: string): Promise<CubeFile> {
  const saved = await fetchCube(cubeId);
  return { config: await parseCubeDsl(saved.dslCode), name: saved.cubeName || "" };
}

/** The files of these cubes, by the id of the cube, each as soon as it is read. */
export function useCubeFiles(ids: string[]): Record<string, CubeFile> {
  const [files, setFiles] = useState<Record<string, CubeFile>>({});
  const wanted = [...new Set(ids)].sort().join("\n");
  useEffect(() => {
    let isHere = true;
    for (const id of wanted ? wanted.split("\n") : []) {
      // One that cannot be read says so where its question is asked.
      readCubeFile(id).then((file) => { if (isHere) setFiles((all) => ({ ...all, [id]: file })); }, () => {});
    }
    return () => { isHere = false; };
  }, [wanted]);
  return files;
}
