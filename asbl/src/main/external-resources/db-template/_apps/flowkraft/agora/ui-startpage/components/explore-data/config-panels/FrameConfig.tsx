"use client";

// A web page inside the dashboard: which one, and the title over it.
import { isShutOut, readAddress, siteOf } from "@/lib/explore-data/web-address";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { BOX, Setting, useTypedBox } from "./parts";
import { TitleSetting } from "./WidgetHeadingConfig";

export function FrameConfig({ config, onChange }: { config: WidgetDisplayConfig; onChange: (config: WidgetDisplayConfig) => void }) {
  const address = (config.iframeUrl as string) ?? "";
  const { box, problem } = useTypedBox(address, address, readAddress, (iframeUrl) => onChange({ ...config, iframeUrl }));
  const isBlocked = address !== "" && isShutOut(address, window.location.protocol);
  return (
    <div className="space-y-1.5">
      <Setting id="txtIframeUrl" label="Address" problem={problem}>
        <input id="txtIframeUrl" type="text" inputMode="url" placeholder="https://example.com" autoFocus={!address} {...box}
          aria-invalid={problem !== "" || undefined} className={`${BOX} ${problem ? "border-error" : ""}`} />
      </Setting>
      {address && <TitleSetting config={config} onChange={onChange} />}
      <p id="hintAddress" className="text-[11px] text-base-content/60">
        {isBlocked ? "A browser shows no http:// page inside a dashboard on https://. Look for the https:// address of the page."
          : address ? `Nothing to see? Many sites do not let others show their pages. Look on ${siteOf(address)} for “Embed” or “Share”, and paste what it gives here.`
            : "The address of a page, or the code a site gives under “Embed”."}
      </p>
    </div>
  );
}
