# Pulse for Revive

Pulse is a separate Herdr mod for reviewing a two-pane session picker. It uses Herdr's theme and agent icons. The session list, recovery commands, snapshots, reboot messages, worktree forks and updates use in-memory fixtures. Closing or resetting the preview discards edits. No agent commands or reboot messages are sent.

## Try the preview

From the repository root, use Node.js 22 or later and the Herdr desktop app. The following commands assume a POSIX shell and an open Herdr **test** window. Set `HERDR_APP_HOME` to that window's configuration directory first.

```sh
preview=$(node design/revive/build-pulse.mjs) &&
node design/revive/check-pulse.mjs "$preview" &&
herdr-app check "$preview" &&
target="${HERDR_APP_HOME:?Set the test window home}/mods/pulse" &&
mkdir "$target" &&
cp -R "$preview/." "$target/"
```

After Herdr loads the new folder, run `herdr-app do mod.open --name pulse`. The copy step stops if the target already exists. The installed Revive mod and its key bindings are left alone.

## Review paths

- Select a session with the arrow keys or 1–4. Choose Payments to try Resume, or Checkout to try Remember and Worktree.
- Open Recovery and choose **More demo cases** for batch resume, retry and forget confirmations.
- Open Snapshots to save a group, view its members, restore it or cancel deletion with Esc.
- Press M for Reboot messages. Try both editors and the post-reboot toggle.
- Open Auto-update to step through a simulated install and rollback.

## How it works

The builder generates a temporary mod from this checkout's dialog, icons and helpers. It substitutes the simulation for host actions and applies preview-only layout changes. It checks for expected source patterns and stops if they change. Review those substitutions when updating the shared dialog. The preview has no CLI entry point and does not ship in `mods/revive`.
