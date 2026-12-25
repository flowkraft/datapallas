"use client";

import type { CubeParamBinding } from "@/lib/stores/canvas-store";
import { bindingTakesTwoEnds, cubeBindableOpsFor } from "@/lib/explore-data/filter-operators";
import {
  bindingWithFilter, DEFAULT_BINDING_OPERATOR, filtersFor, fittingBinding, membersThatFit, nextBinding, type CubeBindableMember,
} from "@/lib/explore-data/cube-selection";
import type { Bindings } from "@/lib/explore-data/use-bindings";
import { List, Row, Step } from "./step-parts";

/**
 * Which filter of the dashboard narrows which field of the cube: the fields of a cube are ticked, so there is no value to put the filter
 * in the place of. The published SQL carries the filter's name (`${country}`), and "All" leaves the condition out.
 */
export function CubeBindStep({ members, bindings, offers, onChange }: {
  /** The fields that can narrow this question, in the order the file of the cube writes them. */
  members: CubeBindableMember[];
  bindings: CubeParamBinding[];
  offers: Bindings;
  /** An edit of the list as it is by then: two changes in a row each start from the one before. */
  onChange: (edit: (now: CubeParamBinding[]) => CubeParamBinding[]) => void;
}) {
  const params = [...offers.filters, ...offers.server];
  // No filter on this dashboard, and nothing bound: there is nothing to say. What the server sets comes with the first filter: a cube
  // that shows everybody their own rows says so in its own file, for all its dashboards.
  if (offers.filters.length === 0 && bindings.length === 0) return null;

  const operatorsFor = (name: string) => { const m = members.find((one) => one.name === name); return cubeBindableOpsFor(m?.type, Boolean(m?.measure)); };
  const change = (i: number, next: (binding: CubeParamBinding) => CubeParamBinding) => onChange((now) => now.map((b, at) => (at === i ? next(b) : b)));
  const update = (i: number, patch: Partial<CubeParamBinding>) => change(i, (b) => fittingBinding({ ...b, ...patch }, members, params));
  const names = membersThatFit(members, params).map((m) => ({ value: m.name, label: m.label ?? m.name }));

  return (
    <Step label="Dashboard filters" add="Let a filter of the dashboard narrow this cube" addId="btnAddCubeBind"
      onAdd={() => onChange((now) => [...now, nextBinding(now, members, params)])}>
      {bindings.map((binding, i) => {
        const operator = binding.operator ?? DEFAULT_BINDING_OPERATOR;
        const member = members.find((m) => m.name === binding.member);
        const paramList = (id: string, label: string, value: string, pick: (param: string) => void) => (
          <List id={id} label={label} value={value} options={filtersFor(member, offers.filters)} others={filtersFor(member, offers.server)} othersLabel="Set by the server for whoever looks" onChange={pick} />
        );
        return (
          <Row key={i} removeId={`btnRemoveCubeBind-${i}`} remove="This filter does not narrow the cube" onRemove={() => onChange((now) => now.filter((_, at) => at !== i))} below={(
            <div className="flex items-center gap-1">
              {paramList(`selectCubeBindParam-${i}`, "The filter", binding.param, (param) => change(i, (b) => bindingWithFilter(b, param, members, params)))}
              {bindingTakesTwoEnds(operator) && <>
                <span className="shrink-0 text-[11px] text-base-content/60">to</span>
                {paramList(`selectCubeBindParamTo-${i}`, "The filter with the upper end", binding.paramTo ?? "", (paramTo) => update(i, { paramTo }))}
              </>}
            </div>
          )}>
            <List id={`selectCubeBindMember-${i}`} label="Field of the cube" value={binding.member} options={names} onChange={(member) => update(i, { member })} />
            <List id={`selectCubeBindOp-${i}`} label="How it is compared" value={operator} options={operatorsFor(binding.member)} onChange={(o) => update(i, { operator: o })} className="max-w-[45%]" />
          </Row>
        );
      })}
    </Step>
  );
}
