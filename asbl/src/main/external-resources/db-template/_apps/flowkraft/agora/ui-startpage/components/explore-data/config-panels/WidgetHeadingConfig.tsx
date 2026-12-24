"use client";

// The words around a widget (#23): the same three settings in every panel, the title in sight, the others under More options.
import type { ReactNode } from "react";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { isPickedFromData } from "@/lib/explore-data/widget-settings";
import { MoreOptions, TextSetting } from "./parts";

/** The words over a widget: a title and a line under it, both optional, and what it says instead of nothing. */
export function widgetHeadingOf(config: WidgetDisplayConfig | undefined): { title: string; subtitle: string; noData: string } {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  return { title: text(config?.widgetTitle), subtitle: text(config?.widgetSubtitle), noData: text(config?.noDataMessage) };
}

interface HeadingProps {
  config: WidgetDisplayConfig;
  onChange: (config: WidgetDisplayConfig) => void;
}

/** The title of a widget. `placeholder`: what stands there while it has none. */
export function TitleSetting({ config, onChange, placeholder = "none" }: HeadingProps & { placeholder?: string }) {
  return (
    <TextSetting id="inputWidgetTitle" label="Title" value={(config.widgetTitle as string) ?? ""} placeholder={placeholder}
      onChange={(v) => onChange({ ...config, widgetTitle: v })} />
  );
}

/** "More options" of a widget: its own ones (`parts` are their names in the settings), then the two every widget has. */
export function MoreSettings({ config, onChange, parts = [], children }: HeadingProps & { parts?: string[]; children?: ReactNode }) {
  const isSet = (part: string) => ![undefined, null, "", false].includes(config[part] as never) && !isPickedFromData(config, part);
  return (
    <MoreOptions changed={[...parts, "widgetSubtitle", "noDataMessage"].filter(isSet).length}>
      {children}
      <SubtitleAndNoData config={config} onChange={onChange} />
    </MoreOptions>
  );
}

function SubtitleAndNoData({ config, onChange }: HeadingProps) {
  return (
    <>
      <TextSetting id="inputWidgetSubtitle" label="Subtitle" value={(config.widgetSubtitle as string) ?? ""} placeholder="none"
        onChange={(v) => onChange({ ...config, widgetSubtitle: v })} />
      {/* #30: what the widget says when its query answers no rows; empty, it shows what it always did. */}
      <TextSetting id="inputNoDataMessage" label="When there is no data, say" value={(config.noDataMessage as string) ?? ""} placeholder="No rows to show."
        onChange={(v) => onChange({ ...config, noDataMessage: v })} />
    </>
  );
}

/** All three together, for a panel that has no "More options" yet. */
export function WidgetHeadingConfig({ config, onChange }: HeadingProps) {
  return (
    <div className="space-y-1.5">
      <TitleSetting config={config} onChange={onChange} />
      <SubtitleAndNoData config={config} onChange={onChange} />
    </div>
  );
}
