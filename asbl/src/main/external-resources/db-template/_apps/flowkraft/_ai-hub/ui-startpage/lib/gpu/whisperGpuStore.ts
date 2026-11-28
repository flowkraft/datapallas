import type { WhisperGpuStatus } from "@/src/services/gpu/whisperGpu";
import { makeGpuStore } from "./gpuStore";

/* The own GPU Whisper as the browser knows it (lib/gpu/gpuStore.ts): its card in Own GPUs, the What runs where row, the Speech to Text tab. */
const store = makeGpuStore<WhisperGpuStatus>("/api/gpu-lc/whisper", (st) => st.onFallback);
export const loadWhisperGpu = store.load;
export const useWhisperGpu = store.use;
export const showWhisperGpu = store.show;
export const whisperGpuAct = store.act;
