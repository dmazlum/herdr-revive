// Assemble a disposable Pulse preview from the checked-out Revive UI, never its CLI.
import { cpSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../mods/revive", import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), "pulse-")), "pulse");
const local = fileURLToPath(new URL("./pulse", import.meta.url));
const read = path => readFileSync(join(source,path),"utf8").replaceAll("\r\n","\n");
let ui = read("main.js");
function replace(pattern, value) {
  const result = ui.replace(pattern, value);
  if(result===ui) throw Error("Revive source changed: "+pattern);
  ui=result;
}
replace('import { run, theme, focused, home, props, closeOverlay, notify, shared, setShared }',
  'import { engine, run, notify, shared, setShared } from "./simulation.js";\nimport { theme, focused, home, props, closeOverlay }');
replace("const engine = engineRunner(herdr);", "export { toggle, button, checking };");
replace('"mods/revive/icons"', '"mods/pulse/icons"');
// No update checks or polling. Pulse reads only the in-memory inventory.
replace(/    this.update = updater[\s\S]*?\n  }/, `    this.loading = false;
    this.checkName = InputState.new({ placeholder: "Snapshot name" });
    this.checkBranch = InputState.new({ placeholder: "New branch name" });
  }`);
replace(/      \.child\(button\(t, "snapshot-back"[\s\S]*?disabled: busy \}\)\)\n/, "");
// Keep one cancellation action next to Delete. The header still navigates back.
replace(/("keep-" \+ id, "Cancel".*\n +\{ small: true, )disabled:/, '$1hint: "Esc", disabled:');
replace('return panelCard(t)\n      .child(h_flex().items_center().gap(10)\n        .child(this.agentTile(t, agent, 32))',
  'return panelCard(t).py(9).gap(5)\n      .child(h_flex().items_center().gap(10)\n        .child(this.agentTile(t, agent, 32))');
replace('const panelBody = (id, extra = 0) => v_flex().id(id).px(20).py(16).gap(12)',
  'const panelBody = (id, extra = 0) => v_flex().id(id).px(20).py(12).gap(8)');
replace('const panelLayout = (t, title, body, footer) =>', 'const panelLayout = (t, title, body, footer, scrollId) =>');
replace('.child(title).child(divider(t)).child(body).child(divider(t)).child(footer);',
  `.child(title).child(divider(t))
  .child(div().relative().min_h(0).flex_shrink(1).child(body)
    .child(Scrollbar.vertical(scrollId).absolute().inset_0()))
  .child(divider(t)).child(footer);`);
replace(/return panelLayout\(t, title, body, footer\);/g,
  'return panelLayout(t, title, body, footer, this.worktreeView ? "revive-worktree-" + (this.worktreeView.done ? "review" : "new") : "revive-snapshots-" + this.snapshotView);');
replace(/    const footer = panelFooter\(t\)\n      \.child\(button\(t, "worktree-back"[\s\S]*?disabled: busy \}\)\);/,
  `    title.child(this.demoBadge(t))
      .child(button(t, "worktree-back", "Back", (_e,cx) => this.backFromWorktree(cx),
        { small: true, icon: "back", hint: "Esc", disabled: busy }));
    const footer = panelFooter(t).child(hint(t, "Preview only. No files will change.", t.muted));`);
replace('"Create and fork"', '"Simulate fork"');
replace(/    const back = button\(t, "recovery-back".*\n/, "");
replace(".pb(12).child(back);", ".pb(12);");
replace(/"Focus", \(\) => \{\s*this.close\(\);\s*run\("pane.focus", \{ terminal: address \}\);\s*\}/, '"Focus", (_e,cx) => this.selectAddress(address,cx)');
replace('text: parts.join(" ")','text: "Demo · " + parts.join(" ")');
replace('"Saved on this computer"', '"Demo · Saved until reset or close"');
if (/\bfetch\(|engineRunner\(|herdr\.exec\(/.test(ui)) throw Error("Unexpected external action");
for (const name of ["main.js", "mod.json", "simulation.js"]) cpSync(join(local,name),join(out,name));
cpSync(join(source,"icons"),join(out,"icons"),{recursive:true});
writeFileSync(join(out,"package.json"), JSON.stringify({type:"module",private:true}));
mkdirSync(join(out,"lib"));
for(const file of ["runtime","core","update"]) cpSync(join(source,"lib",file+".js"), join(out,"lib",file+".js"));
const defaults=read("lib/messages.js").match(/export const DEFAULTS = Object.freeze\([\s\S]*?\n\}\);/)[0];
writeFileSync(join(out,"defaults.js"),defaults);
writeFileSync(join(out,"dialog.js"),ui);
console.log(out);
