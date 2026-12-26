"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { followedByCube, useCanvasStore } from "@/lib/stores/canvas-store";
import { cubeBindableMembers, narrowedBy, selectionOfEvent } from "./cube-selection";
import { askNothing, askOfCube, NO_FIELDS, ticksOf } from "./question-clicks";

interface FieldTree extends HTMLElement {
  initialFilters?: unknown[];
  applySelection?: (selection: unknown) => boolean;
}

/**
 * Ties the field tree of a cube (`<rb-cube-renderer>`) to the question of a widget, both ways: a tick changes the question, and the tree
 * shows what the widget asks when it opens and after an undo. Gives back what the cube said when it could not answer.
 */
export function useCubeTree(widgetId: string, tree: RefObject<HTMLElement | null>, isReady: boolean, cube?: { config: unknown; name: string }): string | null {
  const query = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.dataSource?.visualQuery);
  const cubeId = query?.cubeId ?? "", asked = ticksOf(query?.cubeSelection);
  const [refused, setRefused] = useState<{ cubeId: string; why: string } | null>(null);
  /** What the tree shows; "" is a tree nothing is ticked in, as it starts. */
  const shown = useRef("");
  const { config, name = "" } = cube ?? {};

  useEffect(() => { shown.current = ""; }, [cubeId, isReady]);

  useEffect(() => {
    const el = tree.current;
    if (!isReady || !el || !cubeId) return;
    const onTicked = async (event: Event) => {
      const now = selectionOfEvent(event);
      shown.current = ticksOf(now?.selection);
      if (!now) return askNothing(widgetId);
      const why = await askOfCube(widgetId, (q) => {
        const fields = config ? narrowedBy(cubeBindableMembers(config, now.cubeName || name), now.selection) : undefined;
        // A new question follows the filters of the dashboard. A measure that is not asked for any more takes its condition along.
        const paramBindings = q.cubeSelection ? q.cubeSelection.paramBindings?.filter((b) => !fields || fields.some((f) => f.name === b.member))
          : followedByCube(useCanvasStore.getState(), fields ?? []);
        return { ...q, cubeName: now.cubeName || name, cubeSelection: { ...now.selection, ...(paramBindings?.length ? { paramBindings } : {}) } };
      }, config);
      setRefused(why === null ? null : { cubeId, why });
    };
    el.addEventListener("selectionChanged", onTicked);
    return () => el.removeEventListener("selectionChanged", onTicked);
  }, [widgetId, tree, isReady, cubeId, config, name]);

  useEffect(() => {
    const el = tree.current as FieldTree | null;
    if (!isReady || !el || !cubeId || asked === shown.current) return;
    let isHere = true;
    void (async () => {
      // A tree that a click has just put on the page has its functions a moment later.
      while (isHere && !el.applySelection) await new Promise((next) => setTimeout(next));
      if (!isHere) return;
      shown.current = asked;
      const selection = useCanvasStore.getState().widgets.find((w) => w.id === widgetId)?.dataSource?.visualQuery?.cubeSelection ?? NO_FIELDS;
      el.initialFilters = selection.filters ?? [];
      el.applySelection?.(selection);
    })();
    return () => { isHere = false; };
  }, [widgetId, tree, isReady, cubeId, asked]);

  return refused?.cubeId === cubeId ? refused.why : null;
}
