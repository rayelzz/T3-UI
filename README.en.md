<h1 align="center">T3 UI</h1>
<p align="center"><strong>Switch projects, follow conversations, browse files and commit changes from the T3 Code sidebar.</strong></p>
<p align="center">macOS · T3 Code Nightly · <a href="LICENSE">MIT</a> · <a href="README.md">简体中文</a></p>

<p align="center"><img src="assets/screenshots/dock.png" width="720" alt="Floating project Dock with glass icons magnified around the pointer"></p>

T3 UI is an independent sidebar for [T3 Code](https://t3.codes/). It generates a local frontend from the desktop app you already have. You keep your theme, conversations, backend and official update channel. Installation leaves the app bundle intact and requires no T3 build or extra server.

**[Install](#install) · [Preview](#preview) · [Using the sidebar](#using-the-sidebar) · [Updates and recovery](#updates-and-recovery)**

## Install

You need macOS, a T3 Code build with a custom frontend option in the View menu, and a working `/usr/bin/python3`. The host build tested for this release is `0.1.17-nightly.20261214.6235`. Sidebar controls and script prompts are currently in Simplified Chinese.

1. Download `T3-UI-v0.11.4.zip` from **Releases** and extract it to a folder you plan to keep.
2. Double-click **同步前端.command** (sync frontend). Wait for the output directory to appear in Terminal. If macOS prompts for developer tools, install the Command Line Tools first.
3. In T3, open **View → Use Custom Frontend…** and select the generated **`frontend/`** subfolder containing `index.html`. Review the source before enabling it.
4. Optionally, double-click **自动同步.command** (automatic sync). The message `自动同步已启用` confirms that the first check succeeded.

If your unzip tool dropped the executable bit, open Terminal in the project folder and run `/bin/zsh ./同步前端.command`. Normal use does not require Node.js.

## Preview

<p align="center">
  <img src="assets/screenshots/files.png" width="48%" alt="Dark sidebar showing conversations, a file tree and a Markdown outline">
  <img src="assets/screenshots/git.png" width="48%" alt="Light sidebar showing a Git change tree, file selection and commit controls">
</p>

These images use the actual sidebar components in a simulated host window. Luna, its conversations, files and Git changes are fictional.

## Using the sidebar

| Task | Where to start |
| --- | --- |
| Switch projects | Click a Dock icon or a project name above conversations or files. Drag icons to reorder. Removing a project here archives it in T3. Restore it in project settings. |
| Customize the Dock | Open sidebar settings at the bottom. Choose the side, top, bottom or a spot above the chat composer. Styles include solid, plain, gradient and glass. Blue means running, amber means input required and green means ready for review. |
| Find a conversation | Use the magnifier next to 会话 to search titles and messages in the current project. The adjacent button starts a conversation. |
| Browse files | Use 文件 to open, search or create files. Ignored paths appear dimmed. Right-click to rename or move an item to Trash. The editor and chat share the available width. |
| Navigate an outline | Open a source or Markdown file and click a symbol or heading under 大纲. Use row arrows to fold branches or the header control to fold the whole tree. |
| Resize sections | Click a heading to collapse that section. Drag a divider to resize or double-click to restore the default proportions. |

### Git changes

Click the **branch name** to switch branches. Use the **Git icon in the file toolbar** to review changes. List and tree views share selections. Each selection covers the whole file, including unstaged edits. Untracked files start unchecked. Nested repositories appear separately.

Enter a message and choose 提交 (commit) or 提交并推送 (commit and push). Pushing also sends earlier unpushed commits on the current branch. 修改上次提交 amends the latest commit. Choosing 用 AI 写 or leaving the message blank asks for confirmation before T3 generates a message and commits directly.

### Shortcuts

| Keys | Action |
| --- | --- |
| `⌘ ⌥ 1–9` | Switch to a project by position |
| `⌘ ⌥ 0` | Toggle the floating Dock |
| `⌘ ⌥ ↓` | Jump to the next conversation waiting for input |
| `⌘ Enter` | Commit selected files from the message field |
| `Esc` | Leave search, close a popup or cancel a drag |

Project shortcuts yield to text fields, editors, terminals and dialogs.

## Updates and recovery

- **T3 Code updates.** Automatic sync uses a per-user macOS launch agent named `local.t3ui.sidebar.sync`. It checks at login and when the app changes. Run 同步前端.command any time for a manual sync. `⌘R` only reloads the page.
- **T3 UI updates.** Automatic sync tracks the installed T3 app. To upgrade this sidebar, update the source files and rerun 同步前端.command. If the folder moves, select the new `frontend/` in T3, run 自动同步.command and enter `更新` to register the new path.
- **Troubleshooting.** Check Terminal or `~/Library/Logs/local.t3ui.sidebar.sync.log`. Nightly builds can change internal modules. If sync cannot adapt, select **View → Restore Bundled Frontend**. The sync tool replaces `frontend/` and keeps the previous build in `frontend.previous/`. Keep personal files outside both directories.
- **Disable or uninstall.** If automatic sync is enabled, run 自动同步.command and enter `停用`. Restore the bundled frontend before removing the project folder.

## Runtime and permissions

This repository provides the sidebar, icons and sync tools. Sync reads and validates assets from your installed T3 app, then writes the frontend locally. Automatic sync also verifies the application signature. Generated frontend files stay on your machine.

A custom frontend can use T3 workspace capabilities. Some file and Git actions run Python or Git in a dedicated terminal in the active workspace, subject to that environment’s tools and permissions. Check the working directory and branch before making changes. When Winc is installed locally and terminal access is available, the sidebar prefers it for external file opening. Your system default stays unchanged.

## Development and license

After editing [ui](ui/), run `/usr/bin/python3 sync.py`. For an isolated build, pass `--output` with an empty directory outside the project. Only glass component development needs Node.js, npm and network access. Run `./glass/build.sh` to rebuild the module, then sync again.

T3 UI is an independent community project released under the [MIT license](LICENSE). Thanks to T3 Code, Liquid Glass, React and Tailwind CSS. See [third-party notices](THIRD-PARTY-NOTICES.md) for versions and licenses.
