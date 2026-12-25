// The last settings of a widget that writes numbers: those the whole dashboard has said already, in its own settings. The widget shows
// what holds, and can have another value.
import type { DashboardSettings } from "@/lib/stores/canvas-store";
import type { ContractControl } from "./form";

/** A dashboard whose currency is known: its first amount asked for it. */
export const IN_DOLLARS: DashboardSettings = { currency: "USD" };

export const FROM_DASHBOARD = {
  currency: (name: string): ContractControl =>
    ({ id: `select${name}Currency`, label: "Currency", why: "One amount can be in another currency than the rest of the dashboard." }),
  decimals: (name: string): ContractControl =>
    ({ id: `input${name}Decimals`, label: "Decimals", why: "The cents of one small number matter, where nobody needs those of the others." }),
  short: (name: string): ContractControl =>
    ({ id: `chk${name}Compact`, label: "Short numbers (1.2K)", why: "One small tile has no room for a long number, the others have." }),
};

/** Money, and nobody has said whose: the one time this setting stands in front, under the number format. */
export const whichCurrency = (name: string): ContractControl =>
  ({ id: `select${name}Currency`, label: "Currency", why: "The amount is money and nothing says whose. The first answer is the one of the whole dashboard." });
