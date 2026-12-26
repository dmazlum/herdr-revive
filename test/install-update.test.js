import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blobHash, fetchRelease, releaseFiles, replaceMod, launchUpdate, updateStatus, recoverUpdate, checkMod } from "../mods/revive/lib/install-update.js";

const sha = "a".repeat(40), treeSha = "b".repeat(40), tag = "v0.22.0";
const prefix = "mods/revive/";
const content = new Map([
  ["mod.json", JSON.stringify({ title: "Revive", version: "0.22.0" })], ["main.js", "main"], ["revive.mjs", "engine"],
  ["package.json", '{"type":"module"}'], ["lib/update.js", "version"], ["lib/install-update.js", "worker"],
]);
const tree = () => ({ sha: treeSha, truncated: false, tree: [...content].map(([name, value]) => ({ path: prefix + name, type: "blob", mode: "100644", sha: blobHash(Buffer.from(value)), size: Buffer.byteLength(value) })) });
function fake({ mutate = value => value, bad = null, draft = false } = {}) {
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    if (url.includes("/releases/tags/")) return Response.json({ tag_name: tag, draft, prerelease: false });
    if (url.includes("/commits/")) return Response.json({ sha, commit: { tree: { sha: treeSha } } });
    if (url.includes("/git/trees/")) return Response.json(mutate(tree()));
    const path = url.split(prefix)[1];
    return new Response(path === bad ? "corrupt" : content.get(path));
  };
  return { fetcher, calls };
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "revive-updater-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function mod(path, version) {
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, "mod.json"), JSON.stringify({ title: "Revive", version }));
  writeFileSync(join(path, "main.js"), version);
  return path;
}

test("fetch pins the public release's Git commit and verifies every blob", async t => {
  const root = fixture(t), { fetcher, calls } = fake();
  assert.equal(await fetchRelease(tag, root, fetcher), sha);
  assert.equal(readFileSync(join(root, "main.js"), "utf8"), "main");
  assert.equal(calls.filter(url => url.includes("raw.githubusercontent.com")).length, content.size);
  assert.ok(calls.filter(url => url.includes("raw.githubusercontent.com")).every(url => url.includes(`/${sha}/`)));
});

test("rejects corrupt, draft, truncated, linked, excessive or unsafe releases", async t => {
  for (const options of [
    { bad: "main.js" }, { draft: true }, { mutate: v => ({ ...v, truncated: true }) },
    { mutate: v => ({ ...v, tree: [...v.tree, { ...v.tree[0], path: prefix + "../escape" }] }) },
    { mutate: v => ({ ...v, tree: [...v.tree, { ...v.tree[0], path: prefix + "MOD.JSON" }] }) },
    { mutate: v => ({ ...v, tree: v.tree.map((x, i) => i === 0 ? { ...x, mode: "120000" } : x) }) },
    { mutate: v => ({ ...v, tree: v.tree.map((x, i) => i === 0 ? { ...x, size: 10_000_000 } : x) }) },
  ]) {
    const dir = fixture(t);
    await assert.rejects(fetchRelease(tag, dir, fake(options).fetcher));
  }
  assert.throws(() => releaseFiles({ tree: [] }), /missing/i);
});

test("validates before replacing and preserves unrelated settings and data", async t => {
  const root = fixture(t), target = mod(join(root, "mods", "revive"), "0.21.0"), stage = mod(join(root, "stage"), "0.22.0"), backup = join(root, "previous");
  const settings = join(root, "keys.json"); writeFileSync(settings, "user keys");
  const calls = [];
  await replaceMod({ target, stage, backup, expected: "0.21.0", desired: "0.22.0", check: async path => calls.push(path), health: async path => { assert.equal(path, target); return []; } });
  assert.deepEqual(calls, [stage, target]);
  assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.22.0");
  assert.equal(readFileSync(join(backup, "main.js"), "utf8"), "0.21.0");
  assert.equal(readFileSync(settings, "utf8"), "user keys");
  const second = join(root, "second-backup");
  await replaceMod({ target, stage: backup, backup: second, expected: "0.22.0", desired: "0.21.0", check: async () => {}, health: async () => [] });
  assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.21.0");
  assert.equal(readFileSync(join(second, "main.js"), "utf8"), "0.22.0");
});

test("preflight refusal keeps the old directory and postflight failure restores it", async t => {
  for (const after of [false, true]) {
    const root = fixture(t), target = mod(join(root, "mods", "revive"), "0.21.0"), stage = mod(join(root, "stage"), "0.22.0"), backup = join(root, "previous");
    const check = async () => { if (!after) throw Error("bad stage"); };
    await assert.rejects(replaceMod({ target, stage, backup, expected: "0.21.0", desired: "0.22.0", check, health: async () => { throw Error("doctor failed"); } }), after ? /Previous version restored/ : /bad stage/);
    assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.21.0");
    assert.equal(existsSync(backup), false);
  }
});

test("an occupied lock and source checkout are never overwritten", async t => {
  const root = fixture(t), target = mod(join(root, "mods", "revive"), "0.21.0");
  mkdirSync(join(root, ".revive-updates", "revive", "lock"), { recursive: true });
  await assert.rejects(launchUpdate(target, root, "update", tag), /already running/);
  mkdirSync(join(root, ".git"));
  await assert.rejects(launchUpdate(target, root, "update", tag), /not a checkout/);
});

test("an interrupted swap retains the candidate and restores the prior folder", t => {
  const root = fixture(t), target = mod(join(root, "mods", "revive"), "0.22.0"), dir = join(root, ".revive-updates", "revive");
  const id = "12345678-1234-1234-1234-123456789abc";
  mkdirSync(join(dir, "lock"), { recursive: true });
  writeFileSync(join(dir, "lock", "owner.json"), JSON.stringify({ id, started: Date.now() - 60_000 }));
  mod(join(dir, id, "previous"), "0.21.0");
  writeFileSync(join(dir, "status.json"), JSON.stringify({ id, status: "running", installed: "0.21.0", tag, operation: "update", started: Date.now() - 60_000 }));
  assert.equal(updateStatus(target, root).status, "interrupted");
  assert.equal(recoverUpdate(target, root).status, "failed");
  assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.21.0");
  assert.equal(readFileSync(join(dir, id, "interrupted-candidate", "main.js"), "utf8"), "0.22.0");
  assert.equal(existsSync(join(dir, "lock")), false);
});


test("interrupted rollback restores both the current installation and its reusable backup", async t => {
  for (const phase of ["before-candidate-swap", "after-candidate-swap", "after-recovery"]) {
    const root = fixture(t), target = join(root, "mods", "revive"), dir = join(root, ".revive-updates", "revive");
    mkdirSync(join(root, "mods"), { recursive: true });
    const id = "12345678-1234-1234-1234-123456789abc", previousId = "abcdefab-abcd-abcd-abcd-abcdefabcdef", started = Date.now() - 60_000;
    const originalBackup = join(dir, previousId, "previous");
    mkdirSync(join(dir, "lock"), { recursive: true });
    writeFileSync(join(dir, "lock", "owner.json"), JSON.stringify({ id, started }));
    mkdirSync(join(dir, id), { recursive: true });
    mkdirSync(join(dir, previousId), { recursive: true });
    if (phase === "after-recovery") mod(target, "0.22.0");
    else mod(join(dir, id, "previous"), "0.22.0");
    mod(phase === "after-candidate-swap" ? target : originalBackup, "0.21.0");
    writeFileSync(join(dir, "status.json"), JSON.stringify({ id, started, status: "running", installed: "0.22.0", tag: "0.21.0", operation: "rollback", backup: previousId, rollbackVersion: "0.21.0" }));
    const recovered = recoverUpdate(target, root);
    assert.equal(recovered.status, "failed");
    assert.equal(recovered.backup, previousId);
    assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.22.0");
    assert.equal(readFileSync(join(originalBackup, "main.js"), "utf8"), "0.21.0");
    assert.equal(existsSync(join(dir, "lock")), false);
    // The backup referenced by the recovered journal can still be restored.
    await replaceMod({ target, stage: originalBackup, backup: join(dir, "retry-backup"), expected: "0.22.0", desired: "0.21.0", check: async () => {}, health: async () => [] });
    assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.21.0");
  }
});

test("WSL validates custom Windows mount roots via the host executable", async () => {
  const calls = [];
  const folder = "/windows/Users/A Name/.config/herdr-app/mods/revive";
  await checkMod(folder, { platform: "linux", env: { WSL_DISTRO_NAME: "Ubuntu" }, command: async (bin, args) => {
    calls.push([bin, args]); return { stdout: "C:\\Users\\A Name\\.config\\herdr-app\\mods\\revive\n" };
  } });
  assert.deepEqual(calls, [["wslpath", ["-w", folder]], ["herdr-app.exe", ["check", "C:\\Users\\A Name\\.config\\herdr-app\\mods\\revive"]]]);
});

test("recovering a dead worker's terminal-state lock never undoes its successful installation", t => {
  for (const status of ["complete", "failed"]) {
    const root = fixture(t), version = status === "complete" ? "0.22.0" : "0.21.0", target = mod(join(root, "mods", "revive"), version), dir = join(root, ".revive-updates", "revive");
    const id = "12345678-1234-1234-1234-123456789abc", started = Date.now() - 60_000;
    mkdirSync(join(dir, "lock"), { recursive: true }); writeFileSync(join(dir, "lock", "owner.json"), JSON.stringify({ id, started }));
    const backup = mod(join(dir, id, "previous"), "0.21.0");
    const journal = { id, started, status, installed: "0.21.0", tag, operation: "update", backup: id };
    writeFileSync(join(dir, "status.json"), JSON.stringify(journal));
    assert.equal(updateStatus(target, root).status, "interrupted");
    assert.equal(recoverUpdate(target, root).status, status);
    assert.equal(updateStatus(target, root).status, status);
    assert.equal(readFileSync(join(target, "main.js"), "utf8"), version);
    assert.equal(readFileSync(join(backup, "main.js"), "utf8"), "0.21.0");
    assert.equal(existsSync(join(dir, "lock")), false);
    assert.throws(() => recoverUpdate(target, root), /No interrupted/);
  }
});

test("a terminal-state lock still owned by a living worker is never cleared", t => {
  const root = fixture(t), target = mod(join(root, "mods", "revive"), "0.22.0"), dir = join(root, ".revive-updates", "revive");
  const id = "12345678-1234-1234-1234-123456789abc", started = Date.now() - 60_000;
  mkdirSync(join(dir, "lock"), { recursive: true }); writeFileSync(join(dir, "lock", "owner.json"), JSON.stringify({ id, started, pid: process.pid }));
  mkdirSync(join(dir, id)); writeFileSync(join(dir, "status.json"), JSON.stringify({ id, started, pid: process.pid, status: "complete", tag, installed: "0.21.0" }));
  assert.equal(updateStatus(target, root).status, "complete");
  assert.throws(() => recoverUpdate(target, root), /No interrupted/);
  assert.equal(existsSync(join(dir, "lock")), true);
});
