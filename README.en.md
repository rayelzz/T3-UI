<h1 align="center">T3 UI</h1>
<p align="center"><strong>Switch projects, follow conversations, browse files and commit changes from the T3 Code sidebar.</strong></p>
<p align="center">macOS · T3 Code Nightly · <a href="LICENSE">MIT</a> · <a href="README.md">简体中文</a></p>

<p align="center">
  <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-Dock-3440x1440.mp4"><img src="assets/screenshots/tour.webp" width="100%" alt="Moving the Dock to the chat composer and switching projects"></a>
</p>
<p align="center">
  <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-Dock-3440x1440.mp4"><strong>Download the 30-second video</strong></a> · 3440 × 1440 · MP4
  &nbsp; | &nbsp; <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-screenshots-3440x1440.zip">9 full-screen screenshots · ZIP</a>
</p>

T3 UI is an independent sidebar for [T3 Code](https://t3.codes/). It generates a local frontend from the desktop app you already have. You keep your theme, conversations, backend and official update channel. Installation leaves the app bundle intact and requires no T3 build or extra server.

**[Install](#install) · [Preview](#preview) · [Using the sidebar](#using-the-sidebar) · [Updates and recovery](#updates-and-recovery)**

## Install

You need macOS, a T3 Code build with a custom frontend option in the View menu, and a working `/usr/bin/python3`. Local compatibility checks used frontend assets from `0.1.19-nightly.20261228.6911`. Sidebar controls and script prompts are currently in Simplified Chinese.

1. Download `T3-UI-v*.zip` from the [latest T3 UI release](https://github.com/rayelzz/T3-UI/releases/latest) and extract it to a folder you plan to keep.
2. Double-click **同步前端.command** (sync frontend). Wait for the output directory to appear in Terminal. If macOS prompts for developer tools, install the Command Line Tools first.
3. In T3, open **View → Use Custom Frontend…** and select the generated **`frontend/`** subfolder containing `index.html`. Review the source before enabling it.
4. Optionally, double-click **自动同步.command** (automatic sync). The message `自动同步已启用` confirms that the first check succeeded.

If your unzip tool dropped the executable bit, open Terminal in the project folder and run `/bin/zsh ./同步前端.command`. Normal use does not require Node.js.

## Preview

These previews use the real sidebar components in a simulated T3 window. Projects, conversations, star charts, files and Git states are examples. Click any image for the 3440 × 1440 original.

### Side Dock · Project status and active conversations

[![Side Dock · Project status and active conversations](assets/screenshots/workspace.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/workspace.png)

### Settings · Four positions and four icon styles

[![Settings · Four positions and four icon styles](assets/screenshots/settings.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/settings.png)

### Composer · Hover above the chat input to reveal projects

[![Composer · Hover above the chat input to reveal projects](assets/screenshots/dock.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/dock.png)

### Project card · See which conversation needs a decision

[![Project card · See which conversation needs a decision](assets/screenshots/project.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/project.png)

### Bottom Dock · Switch projects from the Mint workspace

[![Bottom Dock · Switch projects from the Mint workspace](assets/screenshots/bottom.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/bottom.png)

### Top Dock · Open from the title bar

[![Top Dock · Open from the title bar](assets/screenshots/top.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/top.png)

### Split view · Jump from the outline to a Markdown heading

[![Split view · Jump from the outline to a Markdown heading](assets/screenshots/files.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/files.png)

### Git changes · Select files by directory

[![Git changes · Select files by directory](assets/screenshots/git.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/git.png)

### Light theme · Review changes in list view

[![Light theme · Review changes in list view](assets/screenshots/list.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/list.png)

## Using the sidebar

| Task | Where to start |
| --- | --- |
| Work board | Click 工作看板 above the thread list to search across projects and see pending requests, unread completions, running threads and threads handled today. Click a card to open the original thread and 返回看板 to return. Each project has a horizontal timeline. Each block contains the full title and a line showing the actual time span. Hover for timing or click to open the thread. Git changes load only when you select a single project. Refresh them on demand. Select one or more projects in the upper right to filter counts, search results and the timeline. Choose 全部项目 or clear the last selection to show all projects. |
| Switch projects | Click a Dock icon or a project name above conversations or files. With glass tiles, slide along the Dock to switch projects or hold and drag to reorder. Other styles let you drag immediately. Removing a project here archives it in T3. Restore it in project settings. |
| Name a project icon | Right-click the icon and choose 命名图标. Use up to four letters, Chinese characters or digits. T3 stores one or two characters. Longer labels stay in this local T3 UI profile. Reset a local label to reveal the original icon. |
| Use a project picture | Right-click a Dock icon or click a project name in the sidebar and choose 选择图片…. Drag the square to frame the image and zoom with the mouse wheel or slider. Only the cropped thumbnail is stored locally in T3 UI. Choose 恢复原图标 to switch back. |
| Customize the Dock | Open sidebar settings at the bottom. Choose the side, top, bottom or a spot above the chat composer. Styles include solid, plain, gradient and glass. Blue means running, amber means input required and green means ready for review. |
| Switch threads from the Dock | Hover over a project and click a thread to open it. A blue spinner marks running threads. A green check marks completed threads you haven’t viewed yet. Opening one clears it from the popover. |
| Find a conversation | Use the magnifier next to 会话 to search titles and messages in the current project. The adjacent button starts a conversation. |
| Manage folders | Click the project name → 项目目录 to discover or attach folders, browse and search them, or open T3 connection settings. Removing an attached folder only stops tracking it. |
| Browse files | Right-click a file, folder or empty area for contextual actions. Use ⌘ or Shift to select multiple items, or select two files to compare. Press F2 to rename, drag to move or ⌥-drag to copy. Existing files are preserved. Filter or sort from the toolbar’s ⋯ menu. |
| Search and replace | Right-click a folder to scope a search. Use case, whole-word, regex and path filters. Expand replace and right-click a highlighted match to replace one occurrence. Preview changes by line, file, folder or across all results. |
| Navigate an outline | Click a symbol or heading under 大纲. The outline remembers folds per file and can sit below the file tree, below the editor or to its right. |
| Resize sections | Click a heading to collapse that section. Drag a divider to resize or double-click to restore the default proportions. |

### Git changes

Click the **branch name** to switch branches and right-click a branch or tag for more actions. Use the **Git icon in the file toolbar** to review changes. Click a file to compare just that file, side by side by default. Choose ⋯ → 查看全部改动 for the full repository diff. Right-click a changed file to open it, view a diff, stash or roll back. Rollback keeps a stash that you can restore via ⋯ → 仓库、工作树与储藏.

- The default 变更列表 commits whole files, including unstaged edits. Untracked files start unchecked. Nested repositories appear separately. Choose ⋯ → 显示与排序 → 暂存区布局 to commit only staged content. Checkboxes in this layout update the Git index.
- Enter a message and choose 提交 (commit) or 提交并推送 (commit and push). Pushing also sends earlier unpushed commits on the current branch. 修改上次提交 amends the latest commit.
- Choose 用 AI 写 → 在 T3 输入框起草请求 to draft a request in the current chat. Review and send it, then choose 从当前会话取回文案 to preview the reply and fill the commit box. The default layout also offers T3’s explicit generate-and-commit action. An empty message does not start a commit.

Content search matches individual lines. Replacements use literal text. Replace All is disabled for incomplete results. Batch writes recheck each file, stop on conflicts and report how many files changed.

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

The board greets you using local time and the name or username of the signed-in T3 account. On desktop the fallback is the macOS account name read during sync. That fallback is stored only in the locally generated frontend. Keep that directory private.

This repository provides the sidebar, icons and sync tools. Sync reads and validates assets from your installed T3 app, then writes the frontend locally. Automatic sync also verifies the application signature. Generated frontend files stay on your machine.

A custom frontend can use T3 workspace capabilities. Some file and Git actions run Python or Git in a dedicated terminal in the active workspace, subject to that environment’s tools and permissions. Check the working directory and branch before making changes. When Winc is installed locally and terminal access is available, the sidebar prefers it for external file opening. Your system default stays unchanged.

## Development and license

After editing [ui](ui/), run `/usr/bin/python3 sync.py`. For an isolated build, pass `--output` with an empty directory outside the project. Only glass component development needs Node.js, npm and network access. Run `./glass/build.sh` to rebuild the module, then sync again.

T3 UI is an independent community project released under the [MIT license](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md) for versions and licenses.

## Acknowledgments

Special thanks to [YCode](https://github.com/yaibest/ycode) for inspiring the design of T3 UI. We also thank T3 Code, Liquid Glass, React and Tailwind CSS.
