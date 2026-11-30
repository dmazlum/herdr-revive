// omp's extension against a fake omp and a fake engine that logs what it is sent.
// It is TypeScript, as omp loads it: Node runs it here when it can strip types.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, chmodSync, realpathSync, symlinkSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { agentKey, carriedFlags, command, hookPayload, isOneShot, readRecord, canFork, needsOf, shouldResume } from "../mods/revive/lib/core.js";
import { armOmpRun, ompRunArmed } from "../mods/revive/lib/omp-run.js";
import { vetRecord } from "../mods/revive/revive.mjs";
import { POSIX_HARNESS } from "./helpers/platform.js";

const ID = "0190f3a2-7c41-7b5e-9d2a-3e6f1c8b4a17";
const FILE = `/h/.omp/agent/sessions/-w/2026-01-01T00-00-00-000Z_${ID}.jsonl`;
let copies = 0;

function isolateState(t) {
  const saved = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = mkdtempSync(join(tmpdir(), "revive-omp-state-"));
  t.after(() => {
    if (saved === undefined) delete process.env.XDG_STATE_HOME; else process.env.XDG_STATE_HOME = saved;
  });
}

async function load(t, env = { HC_TERMINAL_ID: "t1" }) {
  if (!process.features.typescript) { t.skip("Node cannot strip TypeScript"); return null; }
  const mod = mkdtempSync(join(tmpdir(), "revive-omp-"));
  mkdirSync(join(mod, "omp"));
  mkdirSync(join(mod, "lib"));
  copyFileSync("mods/revive/lib/extension.js", join(mod, "lib", "extension.js"));
  copyFileSync("mods/revive/lib/omp-run.js", join(mod, "lib", "omp-run.js"));
  writeFileSync(join(mod, "package.json"), '{ "type": "module" }\n');
  writeFileSync(join(mod, "revive.mjs"), `import fs from "node:fs";
let text = ""; for await (const c of process.stdin) text += c;
fs.appendFileSync(${JSON.stringify(join(mod, "log"))}, JSON.stringify([process.argv.slice(2), JSON.parse(text)]) + "\\n");
`);
  const file = join(mod, "omp", `revive-${copies++}.ts`);
  copyFileSync("mods/revive/omp/revive.ts", file);
  const handlers = {};
  const saved = process.env.HC_TERMINAL_ID;
  process.env.HC_TERMINAL_ID = env.HC_TERMINAL_ID ?? "";
  try {
    const ext = (await import(pathToFileURL(file))).default;
    await ext({ on: (name, fn) => { handlers[name] = fn; } });
  } finally {
    if (saved === undefined) delete process.env.HC_TERMINAL_ID; else process.env.HC_TERMINAL_ID = saved;
  }
  const log = () => (existsSync(join(mod, "log")) ? readFileSync(join(mod, "log"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  const starts = async (count) => {
    for (let i = 0; log().length < count && i < 100; i++) await delay(20);
    return log();
  };
  const marker = (args) => join(process.env.XDG_STATE_HOME, "herdr-revive", "omp-runs", args.at(-1));
  return { handlers, starts, marker, log };
}

const ctx = (mode = "tui", file = FILE, id = ID) => ({
  mode,
  cwd: "/w",
  sessionManager: { getSessionId: () => id, getSessionFile: () => file },
});

test("omp is known by its command line and its report, and only as the first word", () => {
  assert.equal(agentKey("omp"), "omp");
  assert.equal(agentKey(null, ["omp"]), "omp");
  assert.equal(agentKey(null, ["/home/me/.local/bin/omp", "--model", "opus"]), "omp");
  assert.equal(agentKey(null, ["vim", "omp"]), null);
  assert.equal(agentKey(null, ["pi"]), "pi", "pi stays pi");
});

test("omp resumes with --resume and forks with --fork, keeping its flags", () => {
  assert.deepEqual(command({ agent: "omp", session: ID, flags: ["--model", "opus"] }), ["omp", "--model", "opus", "--resume", ID]);
  assert.deepEqual(command({ agent: "omp", session: ID, flags: [] }, "fork"), ["omp", "--fork", ID]);
  assert.deepEqual(command({ agent: "omp", session: ID, env: { PI_CODING_AGENT_DIR: "/p" } }), ["omp", "--resume", ID]);
  assert.equal(canFork("omp"), true);
  assert.deepEqual(
    carriedFlags("omp", ["omp", "--model=opus", "--thinking", "high", "--profile", "work", "--approval-mode", "write", "--resume", "x", "-e", "/x.ts", "fix it"]),
    ["--model=opus", "--thinking", "high", "--profile", "work", "--approval-mode", "write"],
  );
});

test("omp runs that answer and quit are not sessions to bring back", () => {
  for (const argv of [["omp", "-p", "hi"], ["omp", "--print"], ["omp", "--mode", "rpc"], ["omp", "--mode=json"], ["omp", "--no-session"], ["omp", "--export", "/s.jsonl"]]) {
    assert.equal(isOneShot("omp", argv), true, argv.join(" "));
  }
  assert.equal(isOneShot("omp", ["omp", "--model", "opus"]), false);
});

test("omp's payload is recognized by its transcript path", () => {
  const p = hookPayload({ hook_event_name: "SessionStart", session_id: ID, transcript_path: FILE, argv: ["omp", "--model", "m"] });
  assert.equal(p.agent, "omp");
  assert.deepEqual(p.argv, ["omp", "--model", "m"]);
  assert.equal(readRecord({ "revive.agent": "omp", "revive.session": ID, "revive.flags": '["--model","m","--hook","/h.ts"]' }).flags.join(" "), "--model m");
});

test("omp's /exit closes the run even if its start hook is still queued", async (t) => {
  isolateState(t);
  const omp = await load(t);
  if (!omp) return;
  omp.handlers.session_start({ type: "session_start" }, ctx());
  await omp.handlers.session_shutdown({ type: "session_shutdown" }, ctx());
  const [[args, start]] = await omp.starts(1);
  assert.equal(existsSync(omp.marker(args)), false);
  assert.equal(start.session_id, ID);
  assert.equal(start.transcript_path, FILE);
  assert.equal(start.argv[0], "omp");
  assert.equal(start.source, "startup");
});

test("omp ended by a signal keeps its session", async (t) => {
  isolateState(t);
  for (const signal of ["SIGTERM", "SIGHUP"]) {
    const omp = await load(t);
    if (!omp) return;
    omp.handlers.session_start({}, ctx());
    // omp's own handler starts the teardown; Revive's listener runs right after it.
    const done = omp.handlers.session_shutdown({}, ctx());
    process.emit(signal, signal);
    await done;
    const [[args]] = omp.log();
    assert.equal(existsSync(omp.marker(args)), true, signal);
    const oldResume = process.env.REVIVE_RESUME;
    process.env.REVIVE_RESUME = JSON.stringify({ agent: "omp", session: ID, ompRun: args.at(-1) });
    try {
      const resumed = await load(t);
      resumed.handlers.session_start({}, ctx());
      await resumed.handlers.session_shutdown({}, ctx());
      assert.equal(existsSync(omp.marker(args)), false, "exiting the recovered agent must also close the previous record");
      await resumed.starts(1);
    } finally {
      if (oldResume === undefined) delete process.env.REVIVE_RESUME; else process.env.REVIVE_RESUME = oldResume;
    }
  }
});

test("manual Resume owns the old run, not an unrelated or nested session", async (t) => {
  isolateState(t);
  const run = armOmpRun();
  const resume = JSON.stringify({ agent: "omp", session: ID, ompRun: run });
  const saved = process.env.REVIVE_RESUME;
  try {
    process.env.REVIVE_RESUME = resume;
    const unrelated = await load(t);
    if (!unrelated) return;
    const other = "0190f3a2-0000-7b5e-9d2a-3e6f1c8b4a18";
    unrelated.handlers.session_start({}, ctx("tui", FILE.replace(ID, other), other));
    await unrelated.handlers.session_shutdown();
    assert.ok(ompRunArmed(run), "a wrapper's other session cannot close the requested run");
    await unrelated.starts(1);

    process.env.REVIVE_RESUME = resume;
    const parent = await load(t);
    parent.handlers.session_start({}, ctx());
    const nested = await load(t);
    nested.handlers.session_start({}, ctx());
    await nested.handlers.session_shutdown();
    assert.ok(ompRunArmed(run), "a nested process reopening the same session cannot close the parent run");
    await parent.handlers.session_shutdown();
    assert.equal(ompRunArmed(run), false, "only the resumed process closes the old run");
    await Promise.all([parent.starts(1), nested.starts(1)]);
  } finally {
    if (saved === undefined) delete process.env.REVIVE_RESUME; else process.env.REVIVE_RESUME = saved;
  }
});

test("a session switched inside omp is recorded like a start", async (t) => {
  isolateState(t);
  const omp = await load(t);
  if (!omp) return;
  const other = "0190f3a2-0000-7b5e-9d2a-3e6f1c8b4a18";
  omp.handlers.session_start({}, ctx());
  omp.handlers.session_switch({ reason: "new", previousSessionFile: FILE }, ctx("tui", FILE.replace(ID, other), other));
  await omp.handlers.session_shutdown({}, ctx("tui", FILE.replace(ID, other), other));
  const events = (await omp.starts(2)).map(([, p]) => [p.session_id, p.source]);
  assert.deepEqual(events, [[ID, "startup"], [other, "new"]]);
});

test("omp outside a herdr terminal, in print or rpc mode, or without a session file sends nothing", async (t) => {
  const outside = await load(t, { HC_TERMINAL_ID: "" });
  if (!outside) return;
  assert.deepEqual(outside.handlers, {});
  const omp = await load(t);
  omp.handlers.session_start({}, ctx("rpc"));
  omp.handlers.session_start({}, ctx("print"));
  omp.handlers.session_start({}, ctx("tui", null));
  omp.handlers.session_switch({ reason: "new" }, ctx("json"));
  await omp.handlers.session_shutdown({}, ctx("tui", null));
  assert.deepEqual(omp.log(), []);
});

test("--allow-home and --session-dir are never carried; --session-dir is a need", () => {
  assert.deepEqual(carriedFlags("omp", ["omp", "--allow-home", "--session-dir", "/s", "--model", "m"]), ["--model", "m"]);
  assert.deepEqual(needsOf("omp", ["omp", "--session-dir=/s", "--model", "m"], { PI_CODING_AGENT_DIR: "/x", HOME: "/h" }), ["PI_CODING_AGENT_DIR", "--session-dir"]);
  assert.deepEqual(needsOf("omp", ["omp", "--model", "m"], {}), []);
  const rec = readRecord({ "revive.agent": "omp", "revive.session": ID, "revive.needs": '["--session-dir"]', "revive.shell": "1" });
  // A --session-dir is never met by the shell: no automatic resume, a hint instead.
  const v = shouldResume(rec, { pid: 2, shellPid: 2, env: {} });
  assert.deepEqual([v.go, v.hint], [false, true]);
  assert.match(v.why, /--session-dir/);
});

test("a config variable need is met only by the shell's own setting", () => {
  const rec = readRecord({ "revive.agent": "claude", "revive.session": ID, "revive.needs": '["CLAUDE_CONFIG_DIR"]', "revive.shell": "1" });
  assert.equal(shouldResume(rec, { pid: 2, shellPid: 2, env: {} }).go, false);
  assert.equal(shouldResume(rec, { pid: 2, shellPid: 2, env: { CLAUDE_CONFIG_DIR: "/h/.claude-work" } }).go, true);
  assert.equal(shouldResume(rec, { pid: 1, shellPid: 1, env: {} }).go, false, "same shell: quiet");
  assert.equal(shouldResume(rec, { pid: 1, shellPid: 1, env: {} }).hint, undefined);
});

test("the folder a record names is used only as the person's own, real folder", POSIX_HARNESS, () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "revive-cwd-")));
  const work = join(root, "work");
  mkdirSync(work);
  symlinkSync(work, join(root, "link"));
  const rec = { agent: "omp", session: ID, cwd: join(root, "link") };
  assert.equal(vetRecord(rec).cwd, work, "links resolved: the checked folder is the one used");
  assert.equal(vetRecord({ ...rec, cwd: join(root, "gone") }).cwdRefused, join(root, "gone"));
  assert.equal(vetRecord(rec, { uid: 999999 }).cwdRefused, rec.cwd, "another user's folder");
  chmodSync(work, 0o777);
  assert.equal(vetRecord(rec).cwdRefused, rec.cwd, "anyone may write there");
  chmodSync(work, 0o775);
  const { uid, gid } = statSync(work);
  assert.equal(vetRecord(rec, { uid, gid: gid + 1 }).cwdRefused, rec.cwd, "another group may write there");
  // The user's own private group (uid = gid, a Linux umask of 002) may; a
  // shared primary group (macOS staff) may not.
  assert.equal(vetRecord(rec, { uid, gid }).cwdRefused, uid === gid ? undefined : rec.cwd);
  chmodSync(work, 0o755);
  assert.equal(shouldResume({ ...readRecord({ "revive.agent": "omp", "revive.session": ID, "revive.shell": "1" }), cwdRefused: true }, { pid: 2, shellPid: 2 }).go, false);
});
