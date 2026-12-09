import type { LlmGpuStatus } from "@/src/services/gpu/llmGpu";
import { makeGpuStore } from "./gpuStore";

/* The agents' model GPU as the browser knows it (lib/gpu/gpuStore.ts): also polled every 3 s while its requests go to the main account. */
const store = makeGpuStore<LlmGpuStatus>("/api/gpu-lc/llm", (st) => st.route.onCloud);
export { readError } from "./gpuStore";
export const loadLlmGpu = store.load;
export const getLlmGpuSnap = store.getSnap;
export const useLlmGpu = store.use;
export const showLlmGpu = store.show;
export const llmGpuAct = store.act;
