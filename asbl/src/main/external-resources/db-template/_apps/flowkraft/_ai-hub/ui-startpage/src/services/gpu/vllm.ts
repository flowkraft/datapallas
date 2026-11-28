/*
 * The "Advanced vLLM settings (JSON)" of the agents' model GPU, one per model (llmGpu.ts): what goes after `vllm serve <model>` on the rented machine, plus the
 * machine's docker image and environment. The format:
 *
 *   { "image": "vllm/vllm-openai:latest", "<option of vllm serve, without the two dashes>": value, ..., "env": { "VLLM_...": "..." } }
 *
 *   true = the flag alone (--enable-auto-tool-choice); false or null = left out; a number or a word = its value; an object or a list = a JSON value
 *   (--speculative-config '{"method":"mtp",...}'). "my_option" and "--my-option" are read as "my-option", like vLLM does.
 *
 * The hub keeps for itself what makes the machine reachable and safe (RESERVED): the model and its served name, address and port, the key, the certificate, and the
 * context size and the precisions (their own choices on the GPU card: the download, and the context memory's --kv-cache-dtype). Only the options of OPTIONS are accepted: the values end up in a shell command on the machine (quoted), and a typo is better refused
 * here than found an hour later as a machine whose vLLM never started. Missing an option? Add it to OPTIONS (vLLM's list: docs.vllm.ai, "Engine Arguments").
 */
export type VllmConfig = { [option: string]: unknown; image?: string; env?: Record<string, string> };

const OPTIONS = new Set([
  // the model and its tokenizer
  "dtype", "quantization", "revision", "tokenizer", "tokenizer-mode", "tokenizer-revision", "code-revision", "trust-remote-code", "load-format", "seed", "hf-overrides",
  "generation-config", "override-generation-config", "max-logprobs", "logprobs-mode", "enforce-eager", "disable-sliding-window", "disable-cascade-attn", "rope-scaling", "rope-theta",
  // chat, tools, reasoning
  "chat-template", "chat-template-content-format", "default-chat-template-kwargs", "response-role", "enable-auto-tool-choice", "tool-call-parser", "reasoning-parser",
  "structured-outputs-config", "guided-decoding-backend", "enable-force-include-usage", "return-tokens-as-token-ids",
  // memory and the KV cache
  "gpu-memory-utilization", "kv-cache-memory", "calculate-kv-scales", "block-size", "swap-space", "cpu-offload-gb", "enable-prefix-caching", "no-enable-prefix-caching",
  "prefix-caching-hash-algo", "kv-sharing-fast-prefill", "mamba-ssm-cache-dtype",
  // several cards
  "tensor-parallel-size", "pipeline-parallel-size", "data-parallel-size", "decode-context-parallel-size", "enable-expert-parallel", "enable-eplb", "eplb-config",
  "distributed-executor-backend", "disable-custom-all-reduce", "max-parallel-loading-workers",
  // how many requests at once
  "max-num-seqs", "max-num-batched-tokens", "enable-chunked-prefill", "no-enable-chunked-prefill", "max-num-partial-prefills", "max-long-partial-prefills",
  "long-prefill-token-threshold", "scheduling-policy", "async-scheduling", "cuda-graph-sizes", "max-seq-len-to-capture", "stream-interval",
  // speed-ups
  "speculative-config", "compilation-config", "attention-backend",
  // images in the prompt
  "limit-mm-per-prompt", "mm-processor-kwargs", "mm-processor-cache-gb", "mm-encoder-tp-mode",
  // logs
  "enable-log-requests", "disable-log-requests", "disable-log-stats", "enable-log-outputs", "max-log-len", "uvicorn-log-level", "disable-fastapi-docs",
]);
const RESERVED: Record<string, string> = {
  model: "the model is the choice above", "served-model-name": "the agents ask for this name", host: "set by the hub", port: "set by the hub (8000)",
  "api-key": "the hub makes a new key for every machine", "ssl-certfile": "the hub makes the certificate", "ssl-keyfile": "the hub makes the certificate",
  "ssl-ca-certs": "the hub makes the certificate", "max-model-len": "the Context size choice sets it", "download-dir": "set by the image",
  "kv-cache-dtype": "the Context memory precision choice sets it",
};
/** Numbers with a sane range (min, max, whole number). */
const NUM: Record<string, [number, number, boolean]> = {
  "gpu-memory-utilization": [0.05, 0.99, false], "tensor-parallel-size": [1, 8, true], "pipeline-parallel-size": [1, 8, true], "data-parallel-size": [1, 8, true],
  "max-num-seqs": [1, 4096, true], "max-num-batched-tokens": [16, 1048576, true], "block-size": [1, 256, true], "swap-space": [0, 512, false], "cpu-offload-gb": [0, 1024, false],
  "max-logprobs": [0, 1000, true], seed: [0, 2 ** 31, true], "max-num-partial-prefills": [1, 64, true], "stream-interval": [1, 1000, true],
};
/** Environment variables of the machine: vLLM's own and a few of the libraries under it. Not API_KEY / TLS_*: the hub sets those. */
const ENV_NAME = /^(VLLM|HF|NCCL|PYTORCH|CUDA|TORCH|OMP|TRITON)_[A-Z0-9_]{1,60}$/;
/** Vast passes the environment as `-e NAME=value` in docker's flags: no spaces, no quotes. */
const ENV_VALUE = /^[A-Za-z0-9_.:,\/+=@%-]{0,200}$/;
const IMAGE = /^[a-z0-9][a-z0-9._\/-]{0,150}(:[A-Za-z0-9._-]{1,60})?(@sha256:[a-f0-9]{64})?$/;

const SAFE = /^[A-Za-z0-9_.:,\/+=@%-]+$/;
/** One word for the shell: as it is when it is plain, otherwise in single quotes. */
export const shq = (s: string) => (SAFE.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
const optName = (k: string) => k.trim().replace(/^-+/, "").replace(/_/g, "-").toLowerCase();

/** The options of the settings as `vllm serve` flags (image and env are not flags). */
export function serveArgs(cfg: VllmConfig): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(cfg)) {
    if (k === "image" || k === "env" || RESERVED[k] || v === false || v === null || v === undefined) continue; // RESERVED: the hub's own (settings saved before an option became one)
    if (v === true) out.push(`--${k}`);
    else if (typeof v === "number") out.push(`--${k} ${v}`);
    else if (typeof v === "string") out.push(`--${k} ${shq(v)}`);
    else out.push(`--${k} ${shq(JSON.stringify(v))}`);
  }
  return out;
}

/** The same object with its keys sorted at every level: two settings are the same when these strings are. */
export const canonical = (v: unknown): string =>
  v && typeof v === "object" && !Array.isArray(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`
    : Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : JSON.stringify(v);

/**
 * Reads the text of the box (or an object) into settings, or says everything that is wrong with it, one line each. `cards` = the cards of the model's machine:
 * tensor x pipeline x data parallel must use all of them.
 */
export function parseVllm(input: unknown, cards: number): { config?: VllmConfig; errors: string[] } {
  let raw: unknown = input;
  if (typeof input === "string") {
    if (input.length > 8000) return { errors: ["The text is too long (8000 characters at most)."] };
    try { raw = JSON.parse(input); } catch (e) { return { errors: [`Not valid JSON: ${(e as Error).message}`] }; }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { errors: ['The settings must be one JSON object: { "option": value, ... }.'] };
  const errors: string[] = [], config: VllmConfig = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 60) errors.push("Too many options (60 at most).");
  for (const [key, v] of entries) {
    if (key === "image") {
      if (typeof v !== "string" || !IMAGE.test(v)) errors.push(`"image" must be a docker image name such as "vllm/vllm-openai:latest".`);
      else config.image = v;
      continue;
    }
    if (key === "env") {
      if (!v || typeof v !== "object" || Array.isArray(v)) { errors.push(`"env" must be an object: { "VLLM_...": "value" }.`); continue; }
      const env: Record<string, string> = {};
      for (const [n, val] of Object.entries(v as Record<string, unknown>)) {
        const s = typeof val === "number" || typeof val === "boolean" ? String(val) : val;
        if (!ENV_NAME.test(n)) errors.push(`env "${n}": only VLLM_*, HF_*, NCCL_*, PYTORCH_*, CUDA_*, TORCH_*, OMP_* and TRITON_* names (capitals) are accepted.`);
        else if (typeof s !== "string" || !ENV_VALUE.test(s)) errors.push(`env "${n}": the value must be one word (letters, digits and _ . : , / + = @ % -, no spaces), 200 characters at most.`);
        else env[n] = s;
      }
      if (Object.keys(env).length > 20) errors.push("env: 20 variables at most.");
      config.env = env;
      continue;
    }
    const k = optName(key);
    if (RESERVED[k]) { errors.push(`"${key}": not here, ${RESERVED[k]}.`); continue; }
    if (!OPTIONS.has(k)) { errors.push(`"${key}": not an accepted vLLM option (the list is OPTIONS in src/services/gpu/vllm.ts).`); continue; }
    if (k in config) { errors.push(`"${key}": given twice.`); continue; }
    if (NUM[k] && v !== null && v !== false) {
      const [min, max, whole] = NUM[k];
      if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || (whole && !Number.isInteger(v))) { errors.push(`"${key}": must be a${whole ? " whole" : ""} number from ${min} to ${max}.`); continue; }
    }
    if (typeof v === "string" && (v.length > 300 || /[\0\r\n]/.test(v))) { errors.push(`"${key}": a value of one line, 300 characters at most.`); continue; }
    if (typeof v === "number" && !Number.isFinite(v)) { errors.push(`"${key}": not a number.`); continue; }
    if (v && typeof v === "object" && JSON.stringify(v).length > 1500) { errors.push(`"${key}": the JSON value is too long (1500 characters at most).`); continue; }
    config[k] = v;
  }
  const n = (k: string) => (typeof config[k] === "number" ? (config[k] as number) : 1);
  const used = n("tensor-parallel-size") * n("pipeline-parallel-size") * n("data-parallel-size");
  if (!errors.length && used !== cards) errors.push(`The machine has ${cards} card${cards === 1 ? "" : "s"}: tensor-parallel-size x pipeline-parallel-size x data-parallel-size must make ${cards} (now ${used}).`);
  return errors.length ? { errors } : { config, errors };
}
