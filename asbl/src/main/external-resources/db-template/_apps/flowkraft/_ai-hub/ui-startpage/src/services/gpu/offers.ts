import { aggregate, aggregateWhisper, loadMachines, machineKey } from "./stats";
import { downloadSec, MODELS, precOf, type LlmModel } from "./llmGpu";
import { PROFILES, searchOffers, whisperDownloadSec, type Fit, type Offer } from "./vast";

/*
 * The offers chooser's list (one for every own GPU: `profile` says what the machine is for, vast.ts PROFILES): a search of Vast.ai, kept a minute per
 * profile and precision (Vast allows a limited number of searched rows a day; Refresh asks again), then filtered, sorted and cut in pages here. When
 * Vast cannot be asked, the last list is shown with a warning. Machines used before carry what was found then (how long they took to get ready, that
 * they failed) and the speeds measured on them.
 */
export type Kind = { name: string; count: number; from: number; fit: Fit };
export type OffersPage = { offers: Offer[]; total: number; page: number; pages: number; pageSize: number; gpus: Kind[]; maxDph: number; reserveGb: number; at: number; stale?: { at: number; why: string } };
/** `model`: for the Whisper machines, the Whisper model of the settings (its download decides the estimate). */
export type OffersQuery = { profile: string; model?: string; precision?: string; page?: number; pageSize?: number; gpu?: string; europe?: boolean; fresh?: boolean; sort?: "price" | "download"; fit?: string[]; used?: boolean };

const KEEP_MS = 60000;
const g = globalThis as unknown as { __gpuOffers?: Map<string, { at: number; offers: Offer[] }> };
const cache = () => (g.__gpuOffers ??= new Map());
const FIT_RANK: Record<Fit, number> = { fast: 0, good: 1, ok: 2, poor: 3, "": 4 };

export async function offersPage(q: OffersQuery): Promise<OffersPage> {
  const pr = PROFILES[q.profile];
  if (!pr) throw new Error("Unknown kind of machine.");
  const llm = pr.llm as LlmModel | undefined;
  const prec = llm ? precOf(llm, q.precision) : undefined;
  const precision = llm && prec && prec.id !== MODELS[llm].defaultPrecision ? prec.id : undefined;
  const key = `${q.profile}:${precision ?? ""}`;
  const hit = cache().get(key);
  let all: Offer[], at: number, stale: OffersPage["stale"];
  if (hit && !q.fresh && Date.now() - hit.at < KEEP_MS) ({ offers: all, at } = hit);
  else {
    try { all = await searchOffers({ profile: pr, precision }); at = Date.now(); cache().set(key, { at, offers: all }); }
    catch (e) {
      if (!hit) throw e;
      ({ offers: all, at } = hit);
      stale = { at, why: `Vast.ai could not be asked now (${(e as Error).message}).` };
    }
  }
  const machines = loadMachines(llm ? "llm" : "whisper");
  let measured: ReturnType<typeof aggregate> = {};
  try { measured = llm ? aggregate() : aggregateWhisper(); } catch { /* nothing measured */ }
  const rows = all.map((o) => {
    const m = o.machineId ? machines[String(o.machineId)] : undefined;
    return {
      ...o,
      used: m ? { readySec: m.readySec, failed: m.failed } : undefined,
      stats: o.machineId ? measured[machineKey(o.machineId)] : undefined,
      dlSec: llm ? downloadSec(o.down, llm, prec?.id) : whisperDownloadSec(o.down, q.model ?? "turbo"),
    };
  });
  const byFit = (o: Offer) => !q.fit || !pr.rated || q.fit.includes(o.fit || "poor") || (q.used !== false && !!o.used);
  const pass = rows.filter((o) => (!q.europe || o.europe || (q.used !== false && !!o.used)) && byFit(o) && (q.used !== false || !o.used));
  const kinds = new Map<string, Kind>();
  for (const o of pass) {
    const k = kinds.get(o.gpu) ?? { name: o.gpu, count: 0, from: o.dph, fit: o.fit };
    k.count++; k.from = Math.min(k.from, o.dph);
    kinds.set(o.gpu, k);
  }
  const shown = pass.filter((o) => !q.gpu || o.gpu === q.gpu)
    .sort((a, b) => (q.sort === "download" ? (a.dlSec ?? 1e9) - (b.dlSec ?? 1e9) : 0) || Number(!!b.used) - Number(!!a.used) || a.dph - b.dph);
  const pageSize = Math.min(50, Math.max(5, Math.floor(q.pageSize ?? 10)));
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const page = Math.min(Math.max(1, Math.floor(q.page ?? 1)), pages);
  return {
    offers: shown.slice((page - 1) * pageSize, page * pageSize), total: shown.length, page, pages, pageSize,
    gpus: [...kinds.values()].sort((a, b) => FIT_RANK[a.fit] - FIT_RANK[b.fit] || a.from - b.from), maxDph: pr.maxDph, reserveGb: pr.diskGb ?? 20, at, ...(stale ? { stale } : {}),
  };
}
