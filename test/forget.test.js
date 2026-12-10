// `revive.mjs forget`: a session its agent's SessionEnd kept (a SIGTERM reports
// "other"), which the tool that sent the signal knows was ended on purpose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { POSIX_HARNESS } from "./helpers/platform.js";

const ENGINE = resolve("mods/revive/revive.mjs");
const ID = "0190f3a2-7c41-7b5e-9d2a-3e6f1c8b4a17";
const OTHER = "0190f3a2-7c41-7b5e-9d2a-3e6f1c8b4a18";

function setup(t, session = ID) {
  const dir = mkdtempSync(join(tmpdir(), "revive-forget-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const labels = { "revive.agent": "claude", "revive.session": session, "revive.cwd": dir, "revive.shell": "4242", "revive.auto": "off" };
  const hc = join(dir, "hc.cjs");
  writeFileSync(hc, `#!/usr/bin/env node
const fs = require("fs"); const [cmd, t, ...rest] = process.argv.slice(2);
if (cmd === "get") console.log(JSON.stringify({ address: t, state: "live", pid: 4242, labels: ${JSON.stringify(labels)}, foreground: { pid: 4242, argv: ["zsh"] } }));
else if (cmd === "label") fs.appendFileSync(${JSON.stringify(join(dir, "labels.log"))}, JSON.stringify([t, ...rest]) + "\\n");
`);
  chmodSync(hc, 0o755);
  const env = { ...process.env, REVIVE_HC: hc, HC_TERMINAL_ID: "t1" };
  delete env.HC_TERMINAL_SOCKET;
  const run = (args, extra = {}) => execFileSync(process.execPath, [ENGINE, "forget", ...args], { env: { ...env, ...extra }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const labelled = () => (existsSync(join(dir, "labels.log")) ? readFileSync(join(dir, "labels.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  return { run, labelled };
}

test("forget clears this terminal's record of the session, and keeps the person's choices", POSIX_HARNESS, (t) => {
  const f = setup(t);
  f.run(["--session", ID]);
  const [call] = f.labelled();
  assert.equal(call[0], "t1");
  assert.ok(call.includes("revive.session="));
  assert.ok(call.includes("revive.agent="));
  assert.ok(!call.some((a) => a.startsWith("revive.auto=")), "auto is the person's choice for the terminal");
});

test("forget takes another terminal by its address", POSIX_HARNESS, (t) => {
  const f = setup(t);
  f.run(["t7", "--session", ID]);
  assert.equal(f.labelled()[0][0], "t7");
});

test("forget leaves a session started in the terminal since then", POSIX_HARNESS, (t) => {
  const f = setup(t, OTHER);
  f.run(["--session", ID]);
  assert.deepEqual(f.labelled(), []);
});

test("forget refuses without a valid session id or a terminal", POSIX_HARNESS, (t) => {
  const f = setup(t);
  assert.throws(() => f.run([]), (err) => /usage: revive.mjs forget/.test(String(err.stderr)));
  assert.throws(() => f.run(["--session", "not an id"]), (err) => /usage: revive.mjs forget/.test(String(err.stderr)));
  assert.throws(() => f.run(["--session", ID], { HC_TERMINAL_ID: "" }), (err) => /usage: revive.mjs forget/.test(String(err.stderr)));
  assert.deepEqual(f.labelled(), []);
});

test("forget does not start a core that is down", POSIX_HARNESS, (t) => {
  const f = setup(t);
  f.run(["--session", ID], { HC_TERMINAL_SOCKET: join(tmpdir(), `revive-no-core-${process.pid}.sock`) });
  assert.deepEqual(f.labelled(), []);
});
