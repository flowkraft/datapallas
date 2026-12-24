"use client";

import { useEffect, useMemo, useState } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { fetchBuiltinParamNames } from "@/lib/rb-api";
import { bindableParams, extractParamIds, extractParamTypes } from "./sql-builder";

export interface Bindable { value: string; label: string }

/** What a value of a question can be taken from instead of being typed: the filters of the dashboard, and what the server knows of
 *  whoever is looking. */
export interface Bindings { filters: Bindable[]; server: Bindable[] }

export interface DashboardBindings extends Bindings {
  /** Its checkboxes, which can switch a condition on and off. */
  switches: Bindable[];
  /** Its whole numbers, which can say how many rows. */
  counts: Bindable[];
}

export function useBindings(): DashboardBindings {
  const parameters = useCanvasStore((s) => s.parametersConfig?.parameters);
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let isHere = true;
    // Who may not ask gets no names, and goes on without them.
    fetchBuiltinParamNames().then((n) => { if (isHere) setNames(n); }, () => {});
    return () => { isHere = false; };
  }, []);
  return useMemo(() => {
    const types = extractParamTypes(parameters);
    const label = (id: string) => parameters?.find((p) => p.id === id)?.label?.trim() || id;
    const offered = bindableParams(extractParamIds(parameters), names).map((p) => ({ value: p.id, label: p.fromServer ? p.id : label(p.id), fromServer: p.fromServer }));
    const own = offered.filter((o) => !o.fromServer);
    const ofType = (type: RegExp) => own.filter((o) => type.test(types[o.value] ?? ""));
    return { filters: own, server: offered.filter((o) => o.fromServer), switches: ofType(/^boolean$/i), counts: ofType(/^(integer|int|long|short)$/i) };
  }, [parameters, names]);
}
