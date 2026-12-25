"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  CallerAttributes,
  LockedParams,
  ReportParameter,
  ShareLink,
  absoluteShareUrl,
  dataPallasAddress,
  describeAttributes,
  describeLocks,
  embedSnippet,
} from "@/lib/explore-data/share-api";
import {
  createShareLink,
  fetchReportParameters,
  listShareLinks,
  mintEmbedToken,
  revokeShareLink,
} from "@/lib/rb-api";
import { useEscape } from "@/lib/hooks/use-escape";
import { useRbElementReady } from "@/components/explore-data/widgets/useRbElementReady";

/**
 * A date a person can read, from what SQLite actually stores.
 *
 * `datetime('now')` writes UTC with no timezone marker — "2026-08-14 17:38:37" — and a browser
 * reading that string treats it as LOCAL time, so simply formatting it lands hours out with nothing
 * on screen to say why. Parsed as UTC explicitly, then shown as a plain date in the reader's own
 * locale: a share link is measured in days, and the second it was minted at helps nobody.
 */
function formatWhen(sqliteUtc: string | null): string {
  if (!sqliteUtc) return "Never";

  const parsed = new Date(`${sqliteUtc.replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) return sqliteUtc;

  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function paramLabel(parameter: ReportParameter): string {
  return parameter.label || parameter.id;
}

/**
 * The multiselect control sends its selection as a CSV string (or '*' for "All"). Only a parameter
 * whose `control` is `multiselect` gets one: no type picks it.
 */
function isMultiValue(parameter: ReportParameter): boolean {
  return parameter.control === "multiselect";
}

function lockValueOf(parameter: ReportParameter, raw: string): string | string[] {
  if (!isMultiValue(parameter) || raw === "*") return raw;
  return raw.split(",").map((v) => v.trim()).filter((v) => v !== "");
}

/**
 * The value control for one locked parameter — the SAME control the viewer would get.
 *
 * It is the report's own <rb-parameters> component, handed a single-parameter list, so a select
 * keeps its options (including the SQL-driven ones), a date keeps its picker and a multi-select
 * keeps its modal. Writing a second renderer here would mean two sets of controls drifting apart,
 * and a lock chosen with a control the viewer never sees.
 */
function LockValueInput({
  parameter,
  onChange,
}: {
  parameter: ReportParameter;
  onChange: (name: string, value: string) => void;
}) {
  const elRef = useRef<HTMLElement | null>(null);
  const ready = useRbElementReady("rb-parameters");

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = (e: Event) => {
      const values = (e as CustomEvent<Record<string, unknown>>).detail ?? {};
      const value = values[parameter.id];
      onChange(parameter.id, value == null ? "" : String(value));
    };
    el.addEventListener("valueChange", handler);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (el as any).parameters = [parameter];
    return () => el.removeEventListener("valueChange", handler);
  }, [parameter, ready, onChange]);

  if (!ready) return null;

  return React.createElement("rb-parameters", {
    ref: elRef,
    id: `shareLockValue-${parameter.id}`,
    style: { display: "block" },
  });
}

/**
 * One line of the attributes editor, kept as a list rather than an object so a half-typed name is
 * still editable: an object keyed by name loses the row the moment the name is blank or repeated.
 */
interface AttributeRow {
  key: number;
  name: string;
  value: string;
}

/** The server's rule, enforced here too so the mistake is visible while it is being made. */
const ATTRIBUTE_NAME = /^[a-z][a-z0-9_]*$/;

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  /** The published report code. Sharing is only possible once a dashboard has been published. */
  reportId: string;
}

/**
 * Manage the links that let people without an account open this dashboard.
 *
 * The Share button opens this dialog; it does NOT create a link. Pressing Share repeatedly would
 * otherwise mint a pile of tokens nobody is tracking. Creating is a deliberate action inside, and
 * every existing link is listed so it can be revoked — which is the only protection a long-lived
 * link has.
 *
 * A newly created URL is shown once. The server stores just a hash, so it genuinely cannot be
 * displayed again later; the answer to a lost link is to create a new one and revoke the old.
 *
 * Locks are chosen here and fixed for the life of the link, for the same reason: a link is never
 * shown or edited again, so there is nowhere to change them afterwards.
 */
export function ShareDialog({ open, onClose, reportId }: ShareDialogProps) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [parameters, setParameters] = useState<ReportParameter[]>([]);
  const [lockedNames, setLockedNames] = useState<string[]>([]);
  const [lockValues, setLockValues] = useState<{ [name: string]: string }>({});
  const [attributeRows, setAttributeRows] = useState<AttributeRow[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [expiry, setExpiry] = useState<"never" | "7" | "30" | "90">("never");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [embedTtl, setEmbedTtl] = useState<"3600" | "86400">("3600");
  const [embedCode, setEmbedCode] = useState("");
  const [embedCopied, setEmbedCopied] = useState(false);

  const reload = useCallback(async () => {
    setError("");
    try {
      setLinks(await listShareLinks(reportId));
    } catch {
      setError("Could not load the existing links. You may not have permission to manage sharing.");
    }
  }, [reportId]);

  useEffect(() => {
    if (!open || !reportId) return;
    setNewUrl("");
    setCopied(false);
    setEmbedCode("");
    setEmbedCopied(false);
    setLockedNames([]);
    setLockValues({});
    setAttributeRows([]);
    void reload();
    // A report with no parameters is normal (canvases published from here usually declare none),
    // so a failure to read them only means "nothing to lock" — it must not hide the links table.
    fetchReportParameters(reportId).then(setParameters, () => setParameters([]));
  }, [open, reportId, reload]);

  // Stable across renders so the <rb-parameters> listener is not rebound on every keystroke.
  const handleLockValue = useCallback((name: string, value: string) => {
    setLockValues((previous) => (previous[name] === value ? previous : { ...previous, [name]: value }));
  }, []);

  useEscape(open, onClose);
  if (!open) return null;

  const toggleLock = (name: string) =>
    setLockedNames((previous) =>
      previous.includes(name) ? previous.filter((n) => n !== name) : [...previous, name],
    );

  const collectLocks = (): LockedParams | undefined => {
    const locked: LockedParams = {};
    for (const parameter of parameters) {
      if (!lockedNames.includes(parameter.id)) continue;
      locked[parameter.id] = lockValueOf(parameter, lockValues[parameter.id] ?? "");
    }
    return Object.keys(locked).length === 0 ? undefined : locked;
  };

  const addAttributeRow = () =>
    setAttributeRows((previous) => [...previous, { key: Date.now() + previous.length, name: "", value: "" }]);

  const changeAttributeRow = (key: number, field: "name" | "value", text: string) =>
    setAttributeRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, [field]: text } : row)),
    );

  const removeAttributeRow = (key: number) =>
    setAttributeRows((previous) => previous.filter((row) => row.key !== key));

  /** A row with no name at all is someone who started typing and changed their mind: skip it. */
  const namedAttributeRows = () => attributeRows.filter((row) => row.name.trim() !== "");

  const badAttributeNames = () =>
    namedAttributeRows()
      .map((row) => row.name.trim())
      .filter((name) => !ATTRIBUTE_NAME.test(name));

  const collectAttributes = (): CallerAttributes | undefined => {
    const attributes: CallerAttributes = {};
    for (const row of namedAttributeRows()) attributes[row.name.trim()] = row.value;
    return Object.keys(attributes).length === 0 ? undefined : attributes;
  };

  /** Says which attribute names the server would refuse, and whether there were any. */
  const refusedAttributeNames = (): boolean => {
    const refused = badAttributeNames();
    if (refused.length === 0) return false;
    setError(
      `${refused.join(", ")} cannot be used as an attribute name. ` +
        "Use lower-case letters, digits and _, starting with a letter.",
    );
    return true;
  };

  const handleCreate = async () => {
    if (refusedAttributeNames()) return;

    setBusy(true);
    setError("");
    try {
      const { url } = await createShareLink(
        reportId,
        expiry === "never" ? undefined : Number(expiry),
        collectLocks(),
        collectAttributes(),
      );
      setNewUrl(absoluteShareUrl(url, await dataPallasAddress()));
      setCopied(false);
      await reload();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not create the link.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: number) => {
    setBusy(true);
    setError("");
    try {
      await revokeShareLink(id);
      await reload();
    } catch {
      setError("Could not revoke the link.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(newUrl);
    setCopied(true);
  };

  // The embed code takes the same locks and attributes as a link: who a page shows the dashboard to
  // is chosen once, above, whichever way it is shared.
  const handleEmbedCode = async () => {
    if (refusedAttributeNames()) return;

    setBusy(true);
    setError("");
    try {
      const { token } = await mintEmbedToken(reportId, Number(embedTtl), collectLocks(), collectAttributes());
      setEmbedCode(embedSnippet(reportId, token, await dataPallasAddress()));
      setEmbedCopied(false);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not create the embed code.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyEmbed = async () => {
    await navigator.clipboard.writeText(embedCode);
    setEmbedCopied(true);
  };

  // Through a portal, exactly like ExportDialog next door — and for a reason that is visible the
  // moment it is missing. The canvas positions its widgets with `transform: translate(...)`, and a
  // transformed ancestor becomes the containing block for `position: fixed` children AND starts its
  // own stacking context. Rendered inline, this dialog was therefore centred on the toolbar's box
  // rather than the viewport (clipped off the top) while canvas widgets painted straight over it —
  // taking the Close button with them.
  return createPortal(
    <div id="overlayShareDialog" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        id="shareDialog"
        role="dialog"
        aria-modal="true"
        aria-label="Share dashboard"
        className="w-full max-w-2xl rounded-xl bg-base-100 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-sans! tracking-normal! mb-1 text-lg font-medium">Share dashboard</h2>
        <p className="mb-4 text-sm text-base-content/60">
          Anyone with a link can open this dashboard without signing in. Links stay valid until you
          revoke them.
        </p>

        {error && (
          <div id="shareError" role="alert" className="alert alert-error mb-4">
            <span>{error}</span>
          </div>
        )}

        {newUrl && (
          <div className="mb-4 rounded-lg border border-success/40 bg-success/10 p-3">
            <p className="mb-2 text-sm font-medium">
              Copy this link now — it is not shown again.
            </p>
            <div className="flex gap-2">
              <input
                id="shareNewUrl"
                readOnly
                value={newUrl}
                className="input input-bordered input-sm w-full font-mono text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button id="btnCopyShareUrl" className="btn btn-sm btn-primary" onClick={handleCopy}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <div id="shareLockParams" className="mb-4 rounded-lg border border-base-300 p-3">
          <p className="mb-2 text-sm font-medium">Lock parameters</p>
          {parameters.length === 0 ? (
            <p className="text-xs text-base-content/60">
              This dashboard has no parameters, so a link always shows all of its data.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                {parameters.map((parameter) => (
                  <div key={parameter.id} className="flex items-start gap-2">
                    <label className="flex w-48 shrink-0 cursor-pointer items-center gap-2 text-xs">
                      <input
                        id={`shareLockParam-${parameter.id}`}
                        type="checkbox"
                        className="checkbox checkbox-xs"
                        checked={lockedNames.includes(parameter.id)}
                        onChange={() => toggleLock(parameter.id)}
                      />
                      <span>{paramLabel(parameter)}</span>
                    </label>
                    <div className="grow">
                      {lockedNames.includes(parameter.id) && (
                        <LockValueInput parameter={parameter} onChange={handleLockValue} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-base-content/60">
                A locked parameter only restricts data if the report&apos;s query uses it.
              </p>
            </>
          )}
        </div>

        <div id="shareAttributes" className="mb-4 rounded-lg border border-base-300 p-3">
          <p className="mb-1 text-sm font-medium">Who this link is for</p>
          <p className="mb-2 text-xs text-base-content/60">
            Values a widget can filter on as <code>{"${dp_attr_<name>}"}</code>, for example
            {" "}<code>customer_id</code>. The person opening the link never sees them and cannot change
            them.
          </p>
          {attributeRows.length > 0 && (
            <div className="mb-2 flex flex-col gap-2">
              {/* a row's ids are its position, first row 0: the key is React's, made from the clock */}
              {attributeRows.map((row, n) => (
                <div key={row.key} className="flex items-center gap-2">
                  <input
                    id={`shareAttrName-${n}`}
                    className="input input-bordered input-xs w-48 font-mono"
                    placeholder="customer_id"
                    value={row.name}
                    onChange={(e) => changeAttributeRow(row.key, "name", e.target.value)}
                  />
                  <input
                    id={`shareAttrValue-${n}`}
                    className="input input-bordered input-xs grow"
                    placeholder="4711"
                    value={row.value}
                    onChange={(e) => changeAttributeRow(row.key, "value", e.target.value)}
                  />
                  <button
                    id={`btnRemoveShareAttribute-${n}`}
                    className="btn btn-ghost btn-xs text-error"
                    onClick={() => removeAttributeRow(row.key)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          <button id="btnAddShareAttribute" className="btn btn-xs" onClick={addAttributeRow}>
            Add attribute
          </button>
        </div>

        <div className="mb-4 flex items-end gap-2">
          <label className="form-control">
            <div className="label">
              <span className="label-text text-xs">Expires</span>
            </div>
            <select
              id="shareExpiry"
              className="select select-bordered select-sm"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as typeof expiry)}
            >
              <option value="never">Never</option>
              <option value="7">In 7 days</option>
              <option value="30">In 30 days</option>
              <option value="90">In 90 days</option>
            </select>
          </label>
          <button
            id="btnCreateShareLink"
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={handleCreate}
          >
            Create link
          </button>
        </div>

        <table id="tableShareLinks" className="table table-sm w-full">
          <thead>
            <tr>
              <th>Created</th>
              <th>Expires</th>
              <th>Locked</th>
              <th>For</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id} id={`shareLink-${link.id}`}>
                <td className="text-xs">{formatWhen(link.createdAt)}</td>
                <td className="text-xs">{formatWhen(link.expiresAt)}</td>
                <td className="text-xs">{describeLocks(link.lockedParams)}</td>
                <td className="text-xs">{describeAttributes(link.attributes)}</td>
                <td className="text-right">
                  <button
                    id={`btnRevokeShareLink-${link.id}`}
                    className="btn btn-ghost btn-xs text-error"
                    disabled={busy}
                    onClick={() => handleRevoke(link.id)}
                  >
                    Revoke
                  </button>
                </td>
              </tr>
            ))}
            {links.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center text-xs opacity-60">
                  Not shared with anyone yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div id="shareEmbed" className="mt-4 rounded-lg border border-base-300 p-3">
          <p className="mb-1 text-sm font-medium">Embed in a web page</p>
          <p className="mb-2 text-xs text-base-content/60">
            Paste this where the dashboard should appear. It shows what a link with the locks and
            attributes above would show, and its token expires. A portal mints a fresh token for each
            page view with <code>POST /api/embed/token</code>.
          </p>
          <div className="flex items-end gap-2">
            <select
              id="shareEmbedTtl"
              className="select select-bordered select-sm"
              value={embedTtl}
              onChange={(e) => setEmbedTtl(e.target.value as typeof embedTtl)}
            >
              <option value="3600">Token valid for 1 hour</option>
              <option value="86400">Token valid for 24 hours</option>
            </select>
            <button id="btnCreateEmbedCode" className="btn btn-sm" disabled={busy} onClick={handleEmbedCode}>
              Get embed code
            </button>
          </div>
          {embedCode && (
            <div className="mt-2 flex items-start gap-2">
              <textarea
                id="shareEmbedCode"
                readOnly
                rows={6}
                value={embedCode}
                className="textarea textarea-bordered w-full font-mono text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button id="btnCopyEmbedCode" className="btn btn-sm btn-primary" onClick={handleCopyEmbed}>
                {embedCopied ? "Copied" : "Copy"}
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button id="btnShareClose" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
