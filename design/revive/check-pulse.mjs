// node design/revive/check-pulse.mjs <folder printed by build-pulse.mjs>
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { mount, labels } from "../../test/helpers/dialog.js";

register("../../test/helpers/dialog-loader.js", import.meta.url);
const { default: Pulse } = await import(pathToFileURL(resolve(process.argv[2], "main.js")));
const { click, key, view, get, render, settle, cx, host } = mount(Pulse, []);
const hit = async id => { click(id); await settle(); render(); };
view.load(cx);
view.loadMessages(cx);
await settle();

await hit("pulse-snapshots");
await hit("snapshot-demo2");
await hit("snapshot-delete-demo2");
assert.match(labels(get("keep-demo2")), /Cancel Esc/);
assert.equal(labels(get("snapshot-back")).trim(), "Back");
key("escape");
assert.equal(view.deleteId, null);
await hit("snapshot-restore");
await hit("snapshot-back");
await hit("snapshot-back");
assert.equal(view.interrupted, 0);
await hit("pulse-snapshots");
await hit("snapshot-new");
view.snapshotName.set_value("Feature work");
await hit("snapshot-save");
assert.equal(view.snapshot.name, "Feature work");
await hit("snapshot-delete-" + view.snapshot.id);
await hit("confirm-" + view.snapshot.id);
assert.equal(view.snapshots.length, 2);
await hit("snapshot-back");

await hit("pulse-reset");
await hit("pulse-recovery");
await hit("more-cases");
await hit("filter-running");
await hit("filter-all");
await hit("batch-recoverable");
await hit("recovery-back");
assert.equal(view.dashboard.pending, null);
await hit("batch-recoverable");
await hit("recovery-confirm");
await hit("recover-t33");
await hit("recovery-confirm");
await hit("recover-t32");
await hit("recovery-back");
assert.equal(view.interrupted, 0);

key("m");
await settle();
get("message-pre");
get("message-post");
await hit("post-on");
assert(view.msgs.postOn);
view.typing = "pre";
await hit("messages-back");
assert.equal(view.page, "sessions");

await hit("pulse-remember");
await hit("session-auto");
assert.equal(view.current().rec.auto, false);
key("w");
await hit("worktree-confirm");
assert(view.worktreeView.done);
await hit("worktree-back");
for (const k of ["f", "d", "t"]) {
  key(k);
  assert.match(labels(get("pulse-sessions")), /Back Esc/);
  await hit("pulse-confirm");
  assert.equal(view.page, "sessions");
}
await hit("pulse-updates");
await hit("pulse-auto");
assert(!view.auto);
for(let i=0;i<3;i++) await hit("pulse-install");
await hit("pulse-rollback");
key("escape");
assert.equal(view.version, "0.22.0");
assert.equal(view.page, "sessions");
assert.deepEqual(host.calls, []);
assert.deepEqual(host.actions, []);
console.log("Pulse dialog checks passed");
