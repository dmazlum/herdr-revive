import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

function marker(run) {
  if (typeof run !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(run)) return null;
  return join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "herdr-revive", "omp-runs", run);
}

export function armOmpRun() {
  const run = randomUUID();
  const file = marker(run);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  return run;
}

export function ompRunArmed(run) {
  const file = marker(run);
  return file !== null && existsSync(file);
}

export function disarmOmpRun(run) {
  const file = marker(run);
  if (file) rmSync(file, { force: true });
}
