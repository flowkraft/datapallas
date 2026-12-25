"use client";

import { useEffect, useMemo, useState } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { fetchBuiltinParamNames } from "@/lib/rb-api";
import { entriesOf, isSelect } from "./filter-kinds";
import { kindsOfServerValue, kindsOfType, type Bindable } from "./question-steps";
import { bindableParams, extractParamIds, extractParamTypes } from "./sql-builder";

export interface Bindings { filters: Bindable[]; server: Bindable[] }

export interface DashboardBindings extends Bindings {
  /** Its checkboxes, which can switch a condition on and off. */
  switches: Bindable[];
  /** Its whole numbers, which can say how many rows. One picked from a column of the data, as a customer is, counts nothing. */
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
    const periods = entriesOf(parameters ?? []).flatMap(({ param, to }) => (to ? [{ from: param.id, to: to.id }] : []));
    const said = (id: string) => parameters?.find((p) => p.id === id)?.label?.trim() || id;
    // A reader sees a period as one filter, with one label.
    const label = (id: string) => { const period = periods.find((p) => p.to === id); return period ? `${said(period.from)} (to)` : said(id); };
    const offered = bindableParams(extractParamIds(parameters), names).map((p) => (
      { value: p.id, label: p.fromServer ? p.id : label(p.id), kinds: p.fromServer ? kindsOfServerValue(p.id) : kindsOfType(types[p.id]), to: periods.find((period) => period.from === p.id)?.to, fromServer: p.fromServer }));
    const own = offered.filter((o) => !o.fromServer);
    const ofType = (type: RegExp) => own.filter((o) => type.test(types[o.value] ?? ""));
    const isPicked = (id: string) => isSelect(parameters?.find((p) => p.id === id)?.choices);
    return { filters: own, server: offered.filter((o) => o.fromServer), switches: ofType(/^boolean$/i), counts: ofType(/^(integer|int|long|short)$/i).filter((o) => !isPicked(o.value)) };
  }, [parameters, names]);
}
