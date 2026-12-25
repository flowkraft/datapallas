"use client";

import { createPortal } from "react-dom";
import { useEscape } from "@/lib/hooks/use-escape";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { PALETTES } from "@/lib/explore-data/chart-colors";
import { writings } from "@/lib/explore-data/dashboard-settings";
import { CurrencySetting, sayForDashboard } from "./config-panels/NumberFormatSetting";
import { ListSetting, NumberSetting, SwatchesSetting, SwitchSetting } from "./config-panels/parts";

/**
 * The settings that are the whole dashboard's, not one widget's (`DashboardSettings`): said here once, and followed by every widget
 * that does not say another value itself. One dialog for them, opened from the toolbar, so a setting of the page never has to find a
 * home on a widget. Each change is stored at once, as every other edit on the canvas is, and published with the rest.
 */
export function DashboardSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency, decimals, compact, locale, palette, autoRefreshMinutes: minutes } = useCanvasStore((s) => s.dashboardSettings);
  useEscape(open, onClose);
  if (!open) return null;

  // On the body, as the Share dialog is: the toolbar it is opened from is a stacking context of its
  // own, and the canvas widgets painted over a dialog rendered inside it - Close included, once the
  // palette (#31) made the dialog tall enough to reach them.
  return createPortal(
    <div
      id="overlayDashboardSettings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        id="dashboardSettings"
        className="bg-base-100 border border-base-300 rounded-xl shadow-lg w-full max-w-md mx-4 p-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboardSettingsTitle"
      >
        <h2 id="dashboardSettingsTitle" className="font-sans! tracking-normal! text-sm font-semibold text-base-content">Dashboard settings</h2>
        <p className="mt-0.5 text-xs text-base-content/60">For all its widgets. One that has a value of its own keeps it.</p>

        <div className="mt-4 space-y-1.5">
          <CurrencySetting id="selectDashboardCurrency" value={currency} none="None: amounts have no sign" onChange={(code) => sayForDashboard({ currency: code })} />
          <NumberSetting id="inputDashboardDecimals" label="Decimals" value={decimals} rules={{ whole: true, atLeast: 0, atMost: 10 }} onChange={(n) => sayForDashboard({ decimals: n })} />
          <SwitchSetting id="chkDashboardCompact" label="Short numbers (1.2K)" value={compact === true} onChange={(on) => sayForDashboard({ compact: on })} />
          <ListSetting id="selectDashboardLocale" label="Numbers and dates" value={locale ?? ""} options={[{ value: "", label: "As in each reader's browser" }, ...writings(locale)]}
            onChange={(tag) => sayForDashboard({ locale: tag })} />
          <SwatchesSetting id="btnDashboardPalette" label="Chart colors" value={palette ?? "default"} sets={PALETTES} onChange={(id) => sayForDashboard({ palette: id })} />
          <NumberSetting id="inputAutoRefresh" label="Refresh every" value={minutes} placeholder="never" unit="minutes" rules={{ whole: true, atLeast: 1 }}
            onChange={(n) => sayForDashboard({ autoRefreshMinutes: n })} />
        </div>
        <p id="autoRefreshHint" className="ml-26 text-[11px] text-base-content/60">
          {minutes === undefined
            ? "The published dashboard shows its data as it was when it was opened."
            : `The published dashboard asks for its data again every ${minutes} minute${minutes === 1 ? "" : "s"}.`}
        </p>

        <div className="flex items-center justify-end mt-4">
          <button
            id="btnCloseDashboardSettings"
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-base-300 text-base-content hover:bg-base-200 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
