"use client";

import type { CubeParamBinding } from "@/lib/stores/canvas-store";
import { bindingTakesTwoEnds, cubeBindableOpsFor } from "@/lib/explore-data/filter-operators";
import { DEFAULT_BINDING_OPERATOR, type CubeBindableMember } from "@/lib/explore-data/cube-selection";
import type { Bindings } from "@/lib/explore-data/use-bindings";
import { List, Row, Step } from "./step-parts";

/**
 * Which filter of the dashboard narrows which field of the cube: the fields of a cube are ticked, so there is no value to put the filter
 * in the place of. The published SQL carries the filter's name (`${country}`), and "All" leaves the condition out.
 */
export function CubeBindStep({ members, bindings, offers, onChange }: {
  /** The dimensions and the measures of the cube, in the order its file writes them. */
  members: CubeBindableMember[];
  bindings: CubeParamBinding[];
  offers: Bindings;
  /** An edit of the list as it is by then: two changes in a row each start from the one before. */
  onChange: (edit: (now: CubeParamBinding[]) => CubeParamBinding[]) => void;
}) {
  const params = [...offers.filters, ...offers.server];
  // No filter on this dashboard, and nothing bound: there is nothing to say.
  if (params.length === 0 && bindings.length === 0) return null;

  const operatorsFor = (name: string) => { const m = members.find((one) => one.name === name); return cubeBindableOpsFor(m?.type, Boolean(m?.measure)); };
  /** The binding with this member and operator, as far as they go together: a date is not one of a list, and a text is not more than another. */
  const fitting = (binding: CubeParamBinding): CubeParamBinding => {
    const offered = operatorsFor(binding.member).map((o) => o.value), asked = binding.operator ?? DEFAULT_BINDING_OPERATOR;
    const operator = offered.includes(asked) || offered.length === 0 ? asked : offered[0];
    return { ...binding, operator, paramTo: bindingTakesTwoEnds(operator) ? binding.paramTo || (params[0]?.value ?? "") : undefined };
  };
  const update = (i: number, patch: Partial<CubeParamBinding>) => onChange((now) => now.map((b, at) => (at === i ? fitting({ ...b, ...patch }) : b)));
  const names = members.map((m) => ({ value: m.name, label: m.name }));
  const paramList = (id: string, label: string, value: string, change: (param: string) => void) => (
    <List id={id} label={label} value={value} options={offers.filters} others={offers.server} othersLabel="Set by the server for whoever looks" onChange={change} />
  );

  return (
    <Step label="Dashboard filters" add="Let a filter of the dashboard narrow this cube" addId="btnAddCubeBind"
      onAdd={() => onChange((now) => [...now, fitting({ member: members[0]?.name ?? "", param: params[0]?.value ?? "" })])}>
      {bindings.map((binding, i) => {
        const operator = binding.operator ?? DEFAULT_BINDING_OPERATOR;
        return (
          <Row key={i} removeId={`btnRemoveCubeBind-${i}`} remove="This filter does not narrow the cube" onRemove={() => onChange((now) => now.filter((_, at) => at !== i))} below={(
            <div className="flex items-center gap-1">
              {paramList(`selectCubeBindParam-${i}`, "The filter", binding.param, (param) => update(i, { param }))}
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
