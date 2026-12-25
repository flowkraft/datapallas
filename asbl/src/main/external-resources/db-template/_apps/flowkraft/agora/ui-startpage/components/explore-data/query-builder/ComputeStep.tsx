"use client";

import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import { ARITHMETIC_OPS, isFormulaColumn, type ComputedColumn } from "@/lib/explore-data/computed-columns";
import { FORMULA_FUNCTIONS, parseFormula } from "@/lib/explore-data/formula";
import { columnKindsOf } from "@/lib/explore-data/sql-builder";
import { freshName, kindOf, nextComputed } from "@/lib/explore-data/question-steps";
import { asOptions, LINK, List, Row, Step, TypedValue } from "./step-parts";

/** The choice "a number I type" among the columns. The parentheses are part of no column's name. */
const A_NUMBER = "(a number)";

const FORMULA_HELP = [
  "Columns by name ([two words] in brackets), numbers, 'texts';",
  "+ - * / ( ), = <> < <= > >=, AND, OR, NOT;",
  ...FORMULA_FUNCTIONS.map((f) => `${f.usage}: ${f.help}`),
].join("\n");

interface ComputeStepProps {
  /** Its own columns: one calculated column is not made of another. */
  table: TableSchema;
  computed: ComputedColumn[];
  /** The ones that are the second part of a date: they stand under Group by. */
  parts: string[];
  onChange: (computed: ComputedColumn[]) => void;
}

export function ComputeStep({ table, computed, parts, onChange }: ComputeStepProps) {
  const { columns } = table;
  const taken = [...columns, ...computed.map((c) => ({ columnName: c.name }))].map((c) => c.columnName);
  const update = (i: number, patch: Partial<ComputedColumn>) => onChange(computed.map((c, at) => (at === i ? { ...c, ...patch } : c)));
  return (
    <Step label="Calculated columns" add="Add a column calculated from others" addId="btnAddComputed" onAdd={() => onChange([...computed, nextComputed(columns, taken, table)])}
      aside={(
        <button id="btnAddFormula" type="button" title={FORMULA_HELP} className={LINK}
          onClick={() => onChange([...computed, { name: freshName(taken), left: "", operator: "", right: "", formula: "" }])}>
          Write a formula
        </button>
      )}>
      {computed.map((c, i) => !parts.includes(c.name) && (
        <CalculatedRow key={i} i={i} column={c} columns={columns} others={taken.filter((name) => name !== c.name)} onChange={(patch) => update(i, patch)}
          onRemove={() => onChange(computed.filter((_, at) => at !== i))} />
      ))}
    </Step>
  );
}

function CalculatedRow({ i, column, columns, others, onChange, onRemove }: {
  i: number; column: ComputedColumn; columns: ColumnSchema[]; others: string[]; onChange: (patch: Partial<ComputedColumn>) => void; onRemove: () => void;
}) {
  const numbers = columns.filter((c) => kindOf(c) === "number");
  const formula = isFormulaColumn(column) ? column.formula! : null;
  const read = formula?.trim() ? parseFormula(formula, columnKindsOf(columns)) : null;
  const name = (
    <TypedValue id={`inputComputedName-${i}`} label="Its name" value={column.name} placeholder="name" onChange={(n) => onChange({ name: n.trim() })}
      wrong={(text) => (!text.trim() ? "It needs a name." : others.some((o) => o.toLowerCase() === text.trim().toLowerCase()) ? "There is a column of this name." : undefined)} />
  );
  /** A column, or a number to type: what it holds says which. */
  const side = (part: "left" | "right") => {
    const value = column[part], id = part === "left" ? "Left" : "Right";
    const isColumn = numbers.some((c) => c.columnName === value);
    return (
      <span className="flex min-w-0 flex-1 items-start gap-1">
        <List id={`selectComputed${id}-${i}`} label={part === "left" ? "This" : "And this"} value={isColumn ? value : A_NUMBER} options={[...asOptions(numbers), { value: A_NUMBER, label: "a number" }]}
          onChange={(v) => onChange({ [part]: v === A_NUMBER ? "1" : v })} />
        {!isColumn && <TypedValue id={`inputComputed${id}-${i}`} label="The number" value={value} type="number" onChange={(v) => onChange({ [part]: v })} />}
      </span>
    );
  };
  return (
    <Row removeId={`btnRemoveComputed-${i}`} remove={`Remove ${column.name || "this column"}`} onRemove={onRemove} below={formula === null ? (
      <div className="flex items-start gap-1">
        {side("left")}
        <List id={`selectComputedOp-${i}`} label="Calculation" value={column.operator} options={ARITHMETIC_OPS} onChange={(operator) => onChange({ operator })} className="shrink-0" />
        {side("right")}
      </div>
    ) : (
      <div title={FORMULA_HELP}>
        <TypedValue id={`inputComputedFormula-${i}`} label="Formula" value={formula} isCode placeholder="IF(status = 'returned', total_amount, 0)" onChange={(f) => onChange({ formula: f })} />
        {/* Why it is not in the question yet. */}
        {read && !read.ok && <p id={`computedFormulaError-${i}`} role="status" className="text-[11px] text-error">{read.error}</p>}
      </div>
    )}>
      {name}
      <span className="shrink-0 text-xs text-base-content/60">=</span>
    </Row>
  );
}
