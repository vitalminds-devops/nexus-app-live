import { AsyncLocalStorage } from 'node:async_hooks';

export interface AiUsage {
  input_tokens: number;
  output_tokens: number;
}
type Recorder = (purpose: string, model: string, usage: AiUsage) => Promise<void>;

// The caller's recorder for the call in flight: it knows the tenant, which Appendix A12's call doesn't pass.
const recorder = new AsyncLocalStorage<Recorder>();

/** Runs `work` with `record` receiving the token usage of the AI calls it makes. */
export const withAiUsage = <T>(record: Recorder, work: () => Promise<T>) => recorder.run(record, work);

/** Appendix A12's `recordAiUsage`: hands the usage to the recorder in scope, if any. Never throws. */
export async function recordAiUsage(purpose: string, model: string, usage: AiUsage) {
  await recorder.getStore()?.(purpose, model, usage).catch(() => undefined);
}
