# Install and manage Revive

[README](../README.md) · [Manual install](#manual-install) · [WSL](#wsl) · [Shortcuts](#keyboard-shortcuts) · [Updates](#updates) · [Uninstall](#uninstall)

For an agent-assisted install, follow the [quick start](../README.md#quick-start).
The agent follows [RECIPE.md](../RECIPE.md#installing-it-for-the-agent-doing-it).

## Manual install

Use the [required tools](../README.md#quick-start) and Git. If you already have
Revive, follow [Updates](#updates). For [WSL](#wsl), configure the Linux shell
and agents inside your distribution.

Review [what the installer changes](#what-install-changes) before running it.
Run `install` only after `herdr-app check` passes.

### macOS and Linux

```sh
git clone https://github.com/dmazlum/herdr-revive
mkdir -p ~/.config/herdr-app/mods
cp -R herdr-revive/mods/revive ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/revive
node ~/.config/herdr-app/mods/revive/revive.mjs install
node ~/.config/herdr-app/mods/revive/revive.mjs doctor
```

### Windows (PowerShell)

```powershell
git clone https://github.com/dmazlum/herdr-revive
New-Item -ItemType Directory -Force ~\.config\herdr-app\mods
Copy-Item -Recurse herdr-revive\mods\revive ~\.config\herdr-app\mods\
herdr-app check ~\.config\herdr-app\mods\revive
node ~\.config\herdr-app\mods\revive\revive.mjs install
node ~\.config\herdr-app\mods\revive\revive.mjs doctor
```

### WSL

With **Herdr 0.1.19's WSL mode**, Node, the agents and their hook/shell configuration
must be installed inside the selected Linux distribution. The mod stays in Herdr's
Windows app folder; the dialog translates that path with `wslpath` before running the
Linux engine. Run the engine's `install` there with its translated path to configure
the Linux agents and zsh/bash, rather than the Windows PowerShell profile.

## Keyboard shortcuts

In `~/.config/herdr-app/keys.json`, keep existing bindings and add the shortcut
under `global`. A global shortcut takes that key combination away from programs
running in the terminal.

- **macOS** — Merge [keys.json](../keys.json) to bind `Cmd+Shift+R`.
- **Linux and Windows** — Optionally add `"ctrl-shift-r": "mod.open:revive"` to bind `Ctrl+Shift+R`.

Select a session in the left panel. Double-click a session or choose **Focus** to switch to its terminal.

| Key | What it does |
| --- | --- |
| `↑` / `↓` or `1`–`9` | Select a session without switching terminals |
| `F` / `D` / `T` | Fork the selected running or verified stopped session right / below / into a new tab |
| `W` | Preview a worktree fork or review a saved request when indicated |
| `Enter` | Resume the selected session |
| `R` | Refresh home, Recovery, the snapshot list or snapshot details |
| `M` | Open Reboot messages |
| `S` | On Reboot messages, send the pre-reboot message (press twice) |
| `Esc` | Go back or close the dialog |

## Verify the installation

In the `doctor` output, look for `true` for your shell and agent. For agents,
`null` means the installer didn't detect the agent. If an entry you need is
`false`, review the installer's messages and the configuration files below.

Start a new agent session in a local Herdr terminal. Send a message, wait for
a reply, then open Revive. Check the agent, session ID and folder in the session
details. For sessions started before installation, see
[Remember an existing session](sessions.md#remember-an-existing-session).

## What `install` changes

Each agent is set up only when it looks installed:

- Claude Code, Codex, pi and omp: their folder exists (`~/.claude`, `~/.codex`,
  `~/.pi/agent`, `~/.omp/agent`, or the folder `CLAUDE_CONFIG_DIR`, `CODEX_HOME` or
  `PI_CODING_AGENT_DIR` names).
- Droid: `~/.factory` exists and the `droid` CLI is on `PATH` or in `~/.local/bin`.
- Cursor: the `cursor-agent` CLI is on `PATH` or in `~/.local/bin`, or
  `~/.local/share/cursor-agent` exists.
- Copilot CLI: `~/.copilot` (or `COPILOT_HOME`) exists and the `copilot` CLI is on `PATH`,
  in `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`.
- Antigravity CLI: the `agy` CLI is on `PATH`, in `~/.local/bin`, or (on Windows) in
  `~\AppData\Local\agy\bin`.
- OpenCode: `~/.config/opencode` exists (or the folder `XDG_CONFIG_HOME` names).

| Agent | What it adds |
| --- | --- |
| Claude Code | `SessionStart` and `SessionEnd` hooks in `~/.claude/settings.json`. The hook names the engine as `"$HOME/…"` when it is under your home folder, so a `settings.json` synced between machines finds it on each. |
| Codex | The same two hooks in `~/.codex/hooks.json`. Codex asks you to trust them the next time it starts. |
| pi | A link from `~/.pi/agent/extensions/herdr-revive.ts` to `mods/revive/pi/revive.ts`. pi loads it the next time it starts, or at `/reload`. On Windows, where a link needs administrator rights, a two-line file that loads `mods/revive/pi/revive.ts` instead. |
| omp | A link from `~/.omp/agent/extensions/herdr-revive.ts` to `mods/revive/omp/revive.ts` (on Windows, the same two-line file). omp loads it the next time it starts. |
| Droid | The two hooks in `~/.factory/hooks.json` if you have one, else in the `hooks` key of `~/.factory/settings.json` (Droid reads that one only while there is no `hooks.json`). Droid warns that its hooks changed and shows them in `/hooks`. |
| Cursor | `sessionStart` and `sessionEnd` in `~/.cursor/hooks.json`. A `~/.cursor` folder alone doesn't count as installed, since the Cursor editor makes one and reads that `hooks.json` too. |
| Copilot CLI | `SessionStart` and `SessionEnd` in a file of its own, `~/.copilot/hooks/herdr-revive.json` (Copilot reads every `*.json` there); `uninstall` deletes it. A `~/.copilot` folder alone doesn't count as installed, since the Copilot app and editors make one too. On Windows each entry also has a `powershell` command, the one Copilot runs there. |
| Antigravity CLI | A `revive` group running `SessionStart` and `Stop` in `~/.gemini/config/hooks.json` (with 30 s timeout). Other groups in the file stay intact, and `~/.gemini` alone does not count without `agy`. |
| Grok | The compatibility hooks in `~/.claude/settings.json` when the Grok CLI is installed. Claude Code shares this file unless it uses `CLAUDE_CONFIG_DIR`. |
| Muse | A plugin bundle, `herdr-revive`, written into `mods/revive/muse-plugin/`, then `muse plugins install … --scope user` and `muse plugins approve herdr-revive`. Muse runs the hooks from a copy in its own cache with a reduced PATH, so the two hook scripts name the engine, node and `hc` by the full paths `install` found (falling back to PATH if node or `hc` has moved since). `install` notes which bundle it installed in `~/.local/state/herdr-revive/muse-plugin`: a bundle that changed (a new version, another engine path, another checkout's install since) replaces the plugin, and if Muse refuses the new one, the old one goes back. It loads only inside an hc terminal. `uninstall` runs `muse plugins remove herdr-revive --delete-data` and deletes the bundle. Muse loads it the next time a session starts. Not on Windows. |
| OpenCode | A link from `~/.config/opencode/revive-opencode/tui.js` to `mods/revive/opencode/tui.js` (on Windows, a two-line file that loads it), and `./revive-opencode` added to the `plugins` array in `~/.config/opencode/cli.json`. The rest of `cli.json` and `opencode.json` (server plugins) stay as they are. OpenCode loads the TUI plugin the next time it starts. |

Droid's, Cursor's, Copilot CLI's and Antigravity CLI's hooks run `revive.mjs hook --agent droid|cursor|copilot|agy`.
Muse's plugin and OpenCode's TUI plugin run `revive.mjs hook --agent muse|opencode`.

Last, it says how many sessions already running in your Herdr terminals
aren't remembered (the ones started before Revive was installed), and points to
`revive.mjs adopt`. It never remembers them itself: install writes only its own files.
`doctor` gives the same count as `unremembered`.

It also adds a short block to the file your shell reads at start:

- **zsh:** `~/.zshrc`. zsh is asked where it is, so a `ZDOTDIR` set in `~/.zshenv` is
  followed.
- **bash on macOS:** the first of `~/.bash_profile`, `~/.bash_login` and `~/.profile` that
  exists. herdr-core starts terminals there as login shells, which don't read `~/.bashrc`.
- **bash on Linux:** `~/.bashrc`, since herdr-core starts bash there without `-l`
  ([herdr-core#99](https://github.com/herdrdev/herdr-core/issues/99)). Only one bash file
  keeps the block: one an earlier version put in a login file is taken out.
- **PowerShell on Windows:** the profile PowerShell names as
  `$PROFILE.CurrentUserCurrentHost`, for `pwsh` when it is installed, else for Windows
  PowerShell (`--pwsh`, `--powershell` or both pick). A new Windows PowerShell 5.1 profile
  whose block names a non-ASCII path gets a byte-order mark, since 5.1 reads a file without
  one as the ANSI code page; an existing file keeps the one it has or hasn't. If the
  execution policy is `Restricted` or `AllSigned`, PowerShell won't run the profile at all:
  `install` says so and how to allow it, and doesn't change the policy.

How it treats your files:

- A symlinked file (a dotfiles repository) is changed where the link points, and every
  file keeps its permissions.
- The first time it changes a file, the original is copied to `<file>.revive-backup`;
  later runs keep that copy.
- If an agent's file isn't valid JSON, that agent is skipped with a note, the file is left
  as it is, and the rest is installed.
- An extension already at pi's or omp's path, or a plugin file at OpenCode's path (a copy
  your package manager placed, say), is left as it is, and `uninstall` takes out only the
  link `install` made.
- A dangling extension or OpenCode plugin symlink is left intact: its destination alone
  cannot prove Revive made it. `install` reports the link and its recorded destination.
  Check that destination; if it is a stale Revive link, remove only the symlink (not its
  destination) and run `revive.mjs install` again. This also applies to links from older
  Revive installs whose source folder moved or disappeared.
- Running it again changes nothing, so it is also how you bring the hooks and the shell
  block up to date after updating Revive. The **Install** button in the dialog does the
  same.

## Installer options

```sh
node ~/.config/herdr-app/mods/revive/revive.mjs install --zsh --bash
node ~/.config/herdr-app/mods/revive/revive.mjs install --pwsh --powershell
node ~/.config/herdr-app/mods/revive/revive.mjs install --no-pi
```

Use the first command for both POSIX shells or the second for both Windows
PowerShell profiles. To skip integrations, pass one or more of `--no-codex`,
`--no-pi`, `--no-omp`, `--no-droid`, `--no-cursor`, `--no-copilot`, `--no-agy`,
`--no-muse` and `--no-opencode`.

## Updates

Herdr leaves updates for user-installed mods to you. While the Revive dialog
is open, it automatically checks GitHub's public releases API at most once a day. The request
includes no token or session data. **What changed** opens the release notes.
**Later** hides this release and **Stop checking** disables future checks.
You can also set `CHECK = false` in `mods/revive/lib/update.js`, but replacing
the folder during an update resets that edit.

Choose **Update now** in a local Herdr space. Automatic updates are **off by
default**. Open **Auto-update** to see the installed version and last known release, check for updates or read release notes. Use the **Automatic updates** switch to allow future stable releases to
install while Revive is open in a local space. Turn it off again at any time; a
started transaction is allowed to finish safely. Stop checking disables auto-update,
and restoring or recovering a previous version also disables it. Failed automatic
attempts are not repeatedly retried for the same release.

Revive pins the selected stable
release to its Git commit, downloads regular files from that commit, and checks
that their Git blob hashes and the version manifest match. A separate Node worker
stages the new mod outside the `mods` directory, runs `herdr-app check`, backs up
the current mod, replaces it and checks the installed mod and `doctor`. If the
post-install checks fail, the previous folder is restored. Herdr may reload the
panel during this process; reopening Revive shows the result. **Restore** switches
back to the backed-up version. No agent, shell, hook, keybinding, or session data
is automatically changed. Review **Install** and release notes if integrations
or shortcuts need updating. Linked installs, source checkouts, or unavailable
`herdr-app check` require the manual update below. With WSL, `herdr-app.exe` must
be reachable from the distro for the check.

The same operations are available without Herdr's dialog:

```sh
node ~/.config/herdr-app/mods/revive/revive.mjs update-install v0.22.0
node ~/.config/herdr-app/mods/revive/revive.mjs update-status
node ~/.config/herdr-app/mods/revive/revive.mjs update-rollback
```

Replace the example tag with the desired published version. Backups and the
status journal are under the Herdr app folder's `.revive-updates/revive` directory
(or the installed folder's name). If the worker dies mid-swap, **Recover previous
version** restores the original directory once the worker is known to be gone.
If the mod itself is missing, use the matching operation's `worker.mjs` outside
`mods` with `--recover <absolute-mod-directory> <absolute-app-directory>` or restore
its `previous` folder manually after verifying the worker is stopped. Never delete
the backup while an update is running. Older installations need one last manual
or agent-assisted update to receive the new button.

### Manual update

1. Check `version` in `~/.config/herdr-app/mods/revive/mod.json`. If you renamed
   the mod folder during installation, use that name throughout.
2. Download the [latest release](https://github.com/dmazlum/herdr-revive/releases/latest)
   and extract it. Read the release notes for changes to `keys.json`.
3. Move the current mod folder outside Herdr's `mods` directory as a backup.
   Copy the release's `mods/revive` folder into its place under the original name.
4. Run `herdr-app check` on the installed folder. Once it passes, merge any
   [shortcut changes](#keyboard-shortcuts) and rerun `install` to refresh hooks
   and shell configuration. Verify the result with `doctor`.

```sh
herdr-app check ~/.config/herdr-app/mods/revive
node ~/.config/herdr-app/mods/revive/revive.mjs install
node ~/.config/herdr-app/mods/revive/revive.mjs doctor
```

To receive release notifications on GitHub, select **Watch → Custom → Releases**.

## Uninstall

Run this before removing the mod folder so Revive can remove its hooks,
extensions and shell startup block.

```sh
node ~/.config/herdr-app/mods/revive/revive.mjs uninstall
```

Then remove the Revive shortcut from `~/.config/herdr-app/keys.json` and the
installed mod folder from `~/.config/herdr-app/mods/`. Your reboot messages stay in
`~/.local/state/herdr-revive/messages.json` (under `$XDG_STATE_HOME` if set); delete it
too to forget them.
