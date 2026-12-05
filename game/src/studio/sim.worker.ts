// Runs headless bot runs off the main thread. Message in: {id, raw, specs}; out: progress + reports.
import { parseContent } from "../content/schema.ts";
import { runOnce, type RunSpec } from "../sim/headless.ts";

interface Job { id: number; raw: unknown; specs: RunSpec[] }

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, raw, specs } = e.data;
  const parsed = parseContent(raw);
  if (!parsed.ok) {
    (self as unknown as Worker).postMessage({ id, error: parsed.issues.join("\n") });
    return;
  }
  for (const spec of specs) {
    const report = runOnce(parsed.content, spec);
    (self as unknown as Worker).postMessage({ id, report });
  }
  (self as unknown as Worker).postMessage({ id, done: true });
};
