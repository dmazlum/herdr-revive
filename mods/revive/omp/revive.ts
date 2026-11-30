// herdr-revive: omp extension. Shutdown has no reason: a signal keeps the
// run marker; a deliberate exit removes it locally.

import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Resolve imports from the installed mod, not from oh-my-pi's extension directory.
const LIB = pathToFileURL(join(dirname(realpathSync(fileURLToPath(import.meta.url))), "..", "lib") + "/");

type Context = {
  mode: string;
  cwd: string;
  sessionManager: { getSessionId(): string; getSessionFile(): string | null | undefined };
};
type Extension = {
  on(name: "session_start" | "session_switch" | "session_shutdown",
    handler: (event: { reason?: string }, ctx: Context) => void | Promise<void>): void;
};

export default async function (pi: Extension) {
  if (!process.env.HC_TERMINAL_ID) return;
  let resumed: { session: string; ompRun: string } | null = null;
  try {
    const context = JSON.parse(process.env.REVIVE_RESUME ?? "null");
    if (context?.agent === "omp" && typeof context.ompRun === "string") {
      resumed = context;
      // The manual context is for this launch, not its child processes.
      if (!Array.isArray(context.flags)) delete process.env.REVIVE_RESUME;
    }
  } catch { /* ignore malformed resume context */ }
  const { revive } = await import(new URL("extension.js", LIB).href);
  const { armOmpRun, disarmOmpRun, ompRunArmed } = await import(new URL("omp-run.js", LIB).href);
  let close: (() => Promise<void>) | undefined;
  let record: ((ctx: Context, source: string) => void) | undefined;

  function start(ctx: Context, source: string) {
    if (ctx.mode !== "tui" || !ctx.sessionManager.getSessionFile()) return;
    if (!record) {
      const inherited = resumed?.session === ctx.sessionManager.getSessionId() ? resumed.ompRun : null;
      if (inherited && !ompRunArmed(inherited)) return;
      const run = inherited || armOmpRun();
      const engine = revive({ agent: "omp", args: ["--agent", "omp", "--omp-run", run] });
      engine.listen();
      close = async () => {
        if (await engine.ended()) return engine.queue;
        disarmOmpRun(run);
      };
      record = (ctx, source) => { void engine.send(ctx, { hook_event_name: "SessionStart", source }); };
    }
    record(ctx, source);
  }

  pi.on("session_start", (_event, ctx) => start(ctx, "startup"));
  pi.on("session_switch", (event, ctx) => start(ctx, event?.reason ?? "switch"));
  pi.on("session_shutdown", () => close?.());
}
