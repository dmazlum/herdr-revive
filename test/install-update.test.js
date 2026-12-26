import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blobHash, fetchRelease, releaseFiles, replaceMod, launchUpdate, updateStatus, recoverUpdate } from "../mods/revive/lib/install-update.js";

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
  mod(join(dir, id, "previous"), "0.21.0");
  writeFileSync(join(dir, "status.json"), JSON.stringify({ id, status: "running", installed: "0.21.0", tag, operation: "update", started: Date.now() - 60_000 }));
  assert.equal(updateStatus(target, root).status, "interrupted");
  assert.equal(recoverUpdate(target, root).status, "failed");
  assert.equal(readFileSync(join(target, "main.js"), "utf8"), "0.21.0");
  assert.equal(readFileSync(join(dir, id, "interrupted-candidate", "main.js"), "utf8"), "0.22.0");
  assert.equal(existsSync(join(dir, "lock")), false);
});
