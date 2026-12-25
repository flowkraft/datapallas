"use client";

// The last settings of a widget: those the whole dashboard has said already, in its settings. Each one shows what holds here. A widget
// that needs another value takes it here, and can give it to the whole dashboard, or go back to it.
import type { ReactNode } from "react";
import { PALETTES } from "@/lib/explore-data/chart-colors";
import { numberIn } from "@/lib/explore-data/number-format";
import { asDerivedWrite, type DashboardSettings } from "@/lib/stores/canvas-store";
import { CurrencySetting, sayForDashboard, useNumbers, type Numbers, type NumberSettings } from "./NumberFormatSetting";
import { NumberSetting, SwatchesSetting, SwitchSetting } from "./parts";

/** How many of them this widget says for itself. */
export const saidHere = ({ currency, decimals, compact }: NumberSettings): number => [currency, decimals, compact].filter((v) => v !== undefined).length;

const LINK = "rounded text-[11px] text-base-content/60 underline-offset-2 hover:text-base-content hover:underline focus-visible:outline-2 focus-visible:outline-primary/60";

/** One of them, and, while the widget has its own, the two ways to have one value again. */
function Setting({ part, isOwn, back, onForAll, onBack, children }: {
  part: keyof DashboardSettings; isOwn: boolean; /** What it goes back to, in words. None: there is nothing. */ back: string | undefined;
  onForAll: () => void; onBack: () => void; children: ReactNode;
}) {
  return (
    <div>
      {children}
      {isOwn && (
        <p className="mt-0.5 flex justify-end gap-3">
          <button id={`btnForDashboard-${part}`} type="button" onClick={onForAll} className={LINK}>Use for the whole dashboard</button>
          {back && <button id={`btnFromDashboard-${part}`} type="button" onClick={onBack} className={LINK}>Back to {back}</button>}
        </p>
      )}
    </div>
  );
}

/** `numbers`: how the widget writes them. `hasMoneyOnly`: each of its columns has decimals of its own, and one currency is for them all.
 *  `palette`: the colors of a chart. */
export function FromDashboard({ numbers, hasMoneyOnly, palette }: {
  numbers?: Numbers; hasMoneyOnly?: boolean; palette?: { own: string | undefined; onChange: (id: string | undefined) => void };
}) {
  const { name = "", how = {}, said, onChange = () => undefined } = numbers ?? {};
  const { dashboard, format, base, currency, isShort, largest } = useNumbers(numbers ?? { how: {}, numbers: [] });
  const say = <K extends "currency" | "decimals" | "compact">(part: K, value: NumberSettings[K]) =>
    onChange({ [part]: value === base[part] ? undefined : value });
  /** One step: the widget has no value of its own any more, and the dashboard has it. */
  const forAll = (change: DashboardSettings, clear: () => void) => {
    clear();
    asDerivedWrite(() => sayForDashboard(change));
  };

  const isMoney = !!numbers && format === "currency";
  const canBeShort = !!numbers && !hasMoneyOnly && (isMoney || format === "number") && (isShort || Math.abs(largest ?? 0) >= 1000);
  // What is counted has no decimals, unless it is written short: 1.2K.
  const isCounted = format === "number" && !isShort && how.decimals === undefined && !(numbers?.numbers ?? []).some((v) => !Number.isInteger(numberIn(v) ?? 0));
  const hasDecimals = !!numbers && !hasMoneyOnly && !isCounted && ["number", "currency", "percent", "percent100"].includes(format);
  const colors = palette?.own ?? dashboard.palette ?? "default";
  if (!(isMoney && currency) && !hasDecimals && !canBeShort && !palette) return null;
  return (
    <div role="group" aria-labelledby="fromDashboard" className="space-y-1.5 border-t border-base-300/60 pt-1.5">
      <p id="fromDashboard" className="text-[11px] text-base-content/50">From the dashboard</p>
      {isMoney && currency && (
        <Setting part="currency" isOwn={how.currency !== undefined} back={base.currency} onBack={() => onChange({ currency: undefined })}
          onForAll={() => forAll({ currency }, () => onChange({ currency: undefined }))}>
          <CurrencySetting id={`select${name}Currency`} value={currency} onChange={(code) => say("currency", code)} />
        </Setting>
      )}
      {hasDecimals && (
        <Setting part="decimals" isOwn={how.decimals !== undefined} back={base.decimals === undefined ? "automatic" : String(base.decimals)}
          onBack={() => onChange({ decimals: undefined })} onForAll={() => forAll({ decimals: how.decimals }, () => onChange({ decimals: undefined }))}>
          <NumberSetting id={`input${name}Decimals`} label="Decimals" value={how.decimals} rules={{ whole: true, atLeast: 0, atMost: 10 }}
            placeholder={String(base.decimals ?? said?.decimals ?? "automatic")} onChange={(v) => say("decimals", v)} />
        </Setting>
      )}
      {canBeShort && (
        <Setting part="compact" isOwn={how.compact !== undefined} back={base.compact ? "short" : "in full"}
          onBack={() => onChange({ compact: undefined })} onForAll={() => forAll({ compact: how.compact }, () => onChange({ compact: undefined }))}>
          <SwitchSetting id={`chk${name}Compact`} label="Short numbers (1.2K)" value={isShort} onChange={(on) => say("compact", on)} />
        </Setting>
      )}
      {palette && (
        <Setting part="palette" isOwn={palette.own !== undefined} back="the dashboard's" onBack={() => palette.onChange(undefined)}
          onForAll={() => forAll({ palette: palette.own }, () => palette.onChange(undefined))}>
          <SwatchesSetting id="btnChartPalette" label="Colors" value={colors} sets={PALETTES}
            onChange={(id) => palette.onChange(id === (dashboard.palette ?? "default") ? undefined : id)} />
        </Setting>
      )}
    </div>
  );
}
