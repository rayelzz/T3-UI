<h1 align="center">T3 UI</h1>
<p align="center"><strong>在 T3 Code 左侧切换项目、查看会话、浏览文件和提交改动。</strong></p>
<p align="center">macOS · T3 Code Nightly · <a href="LICENSE">MIT</a> · <a href="README.en.md">English</a></p>

<p align="center">
  <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-Dock-3440x1440.mp4"><img src="assets/screenshots/tour.webp" width="100%" alt="从设置切换到输入框 Dock，滑过图标并切换项目"></a>
</p>
<p align="center">
  <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-Dock-3440x1440.mp4"><strong>下载 30 秒高清演示</strong></a> · 3440 × 1440 · MP4
  &nbsp; | &nbsp; <a href="https://github.com/rayelzz/T3-UI/releases/download/v0.11.4/T3-UI-screenshots-3440x1440.zip">9 张全屏原图 · ZIP</a>
</p>

T3 UI 是为 [T3 Code](https://t3.codes/) 制作的独立侧栏。它从你已安装的桌面应用生成本地前端，沿用 T3 的主题、会话、后端和官方更新渠道。无需修改应用包、编译 T3 或运行额外服务。

**[快速安装](#快速安装) · [界面预览](#界面预览) · [使用方法](#使用方法) · [更新与恢复](#更新与恢复)**

## 快速安装

需要 macOS、带有「使用自定义前端」菜单的 T3 Code 桌面应用，以及可用的 `/usr/bin/python3`。本地已用 `0.1.19-nightly.20261228.6911` 的前端资源检查接口兼容性。侧栏界面目前为简体中文。

1. 在 [T3 UI 发布页](https://github.com/rayelzz/T3-UI/releases/latest) 下载对应版本的 `T3-UI-v*.zip`，解压到你希望长期保留的目录。
2. 双击 **同步前端.command**，等待终端显示生成目录。首次运行时，若 macOS 提示缺少开发者工具，请先安装 Command Line Tools。
3. 在 T3 的 **查看 → 使用自定义前端…** 中选择刚生成的 **`frontend/`** 子目录。确认目录内有 `index.html`，核对来源后启用。
4. 可选。双击 **自动同步.command**，看到「自动同步已启用」后，T3 安装包变化时会自动重新生成前端。

如果解压工具没有保留执行权限，可在项目目录打开终端运行 `/bin/zsh ./同步前端.command`。正常使用无需 Node.js。

## 界面预览

演示使用真实侧栏组件和模拟的 T3 窗口。Luna、Mint、会话内容、星图、文件与 Git 状态均为虚构示例。点图片打开 3440 × 1440 原图。

### 侧边 Dock · 查看项目状态与当前会话

[![侧边 Dock · 查看项目状态与当前会话](assets/screenshots/workspace.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/workspace.png)

### 侧栏设置 · 四种位置与四种图块外观

[![侧栏设置 · 四种位置与四种图块外观](assets/screenshots/settings.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/settings.png)

### 输入框上沿 · 悬停展开项目

[![输入框上沿 · 悬停展开项目](assets/screenshots/dock.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/dock.png)

### 悬停卡片 · 查看需要确认的会话

[![悬停卡片 · 查看需要确认的会话](assets/screenshots/project.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/project.png)

### 窗口底部 · 在 Mint 工作区展开项目

[![窗口底部 · 在 Mint 工作区展开项目](assets/screenshots/bottom.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/bottom.png)

### 窗口顶部 · 从标题栏向下展开

[![窗口顶部 · 从标题栏向下展开](assets/screenshots/top.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/top.png)

### 文件分屏 · 点击大纲中的「星等与亮度」跳转

[![文件分屏 · 点击大纲中的「星等与亮度」跳转](assets/screenshots/files.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/files.png)

### Git 改动 · 按目录勾选提交范围

[![Git 改动 · 按目录勾选提交范围](assets/screenshots/git.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/git.png)

### 浅色主题 · 按列表检查改动

[![浅色主题 · 按列表检查改动](assets/screenshots/list.png)](https://raw.githubusercontent.com/rayelzz/T3-UI/main/assets/screenshots/list.png)

## 使用方法

| 想做什么 | 从哪里开始 |
| --- | --- |
| 工作看板 | 点会话区上方的「工作看板」，跨项目查找会话、查看待确认、完成未读、执行中和今日已处理的会话。点卡片回到原会话，点左栏「返回看板」继续。今日时间线按项目横排会话，标题完整显示在色框内，框底细线标记最近一轮时段，悬停查看具体时间。选定单个项目后才会读取并显示其 Git 改动，支持手动刷新。右上角可连续勾选多个项目，统计、搜索和时间线随选择更新。点「全部项目」或取消最后一项即可恢复全部。 |
| 切换项目 | 点项目 Dock，或点会话区、文件区的项目名。玻璃模式下沿 Dock 滑动切换项目，长按后拖动排序。其他模式可直接拖动排序。右键移除项目时使用 T3 归档，可在项目设置中恢复。 |
| 命名图标 | 右键项目图标，选「命名图标」。可用 1～4 个汉字、字母或数字。1～2 字保存到 T3，3～4 字仅在本机 T3 UI 显示，恢复默认后重新显示原生图标。 |
| 图片图标 | 右键项目图标或点击侧栏项目名，选「选择图片…」。拖动方框取景，用滚轮或滑杆缩放。只在本机 T3 UI 保存裁好的小图，选「恢复原图标」可切回原来的图标。 |
| 调整 Dock | 在侧栏底部打开设置。可选侧边、顶部、底部或聊天输入框上方，外观有纯色、素色、渐变和玻璃。蓝圈表示运行中，琥珀色表示等待操作，绿色表示完成待查看。 |
| 从 Dock 切换会话 | 悬停项目图标，点击会话标题即可跳转。蓝色转圈表示工作中，绿色对勾表示已完成但还没查看。查看后即从浮窗移除。 |
| 查找会话 | 点「会话」右侧的放大镜，搜索当前项目的标题与消息。点新建图标在当前项目开始会话。 |
| 管理目录 | 点项目名 → 项目目录，添加或发现目录、浏览和查找附加目录，或打开 T3 的连接设置。移除附加目录只取消跟踪。 |
| 浏览文件 | 右键文件、目录或空白处打开对应菜单。用 ⌘ 或 Shift 多选，两份文件可直接比较。按 F2 重命名，拖动可移动，按住 ⌥ 拖动可复制。同名不覆盖。文件工具栏的「⋯」里可筛选和排序。 |
| 搜索与替换 | 右键目录选「在目录中查找」。可选大小写、全字、正则及包含和排除规则。展开替换后，右键高亮处可单独替换，也可按行、文件、目录或全部替换。写入前先预览。 |
| 跳转到符号 | 打开代码或 Markdown 文件，点「大纲」中的函数、类型或标题。按文件记住折叠状态，可移到文件树下方、编辑区下方或右侧。 |
| 调整空间 | 点各区标题单独折叠，拖动分隔线调整高度，双击分隔线恢复初始比例。 |

### Git 改动

点**分支名**切换分支，右键分支或标签查看更多操作。点**文件工具栏的 Git 图标**查看改动。单击文件只对比该文件，默认左右并排。选「⋯ → 查看全部改动」返回整个仓库的差异。右键改动行可打开原文件、查看差异、储藏或回滚。回滚会保留 Git 储藏，可从「⋯ → 仓库、工作树与储藏」恢复。

- 默认「变更列表」按整个文件提交，包含未暂存的编辑。未跟踪文件默认不选，嵌套仓库单独显示。要仅提交暂存内容，选「⋯ → 显示与排序 → 暂存区布局」。该布局的勾选会修改 Git 暂存区。
- 输入提交信息后选「提交」或「提交并推送」。推送包括当前分支此前未推送的提交。「修改上次提交」会替换最近的提交。
- 「用 AI 写 → 在 T3 输入框起草请求」会把请求放到当前会话，由你确认发送。收到回复后，选「从当前会话取回文案」预览并填入提交框。也可在变更列表里明确选择 T3 原生生成并直接提交。留空提交信息不会触发提交。

正文搜索按行匹配，替换内容按纯文本处理。搜索结果不完整时禁用全部替换。批量写入逐个文件检查，遇到冲突时停止并提示已写入数量。

### 快捷键

| 按键 | 操作 |
| --- | --- |
| `⌘ ⌥ 1–9` | 切换到对应位置的项目 |
| `⌘ ⌥ 0` | 打开或收起浮动 Dock |
| `⌘ ⌥ ↓` | 前往下一条等待操作的会话 |
| `⌘ Enter` | 在提交信息框中提交所选文件 |
| `Esc` | 退出搜索、关闭弹层或取消拖动 |

项目快捷键会避开输入框、编辑器、终端和对话框。

## 更新与恢复

- **T3 Code 升级**。自动同步使用当前用户的 macOS 启动任务 `local.t3ui.sidebar.sync`，登录或安装包变动时检查。也可随时运行「同步前端.command」。`⌘R` 只重载当前页面。
- **更新 T3 UI**。自动同步只跟随本机 T3，不下载本仓库的新版本。用新版源码更新原目录后，再运行「同步前端.command」。若换了目录，请重新选择新目录中的 `frontend/`，再运行「自动同步.command」并输入 `更新`。
- **同步遇到问题**。查看终端输出或 `~/Library/Logs/local.t3ui.sidebar.sync.log`。Nightly 的内部模块可能改变。若无法适配，先用 **查看 → 恢复内置前端**。同步只替换 `frontend/`，上一版保留在 `frontend.previous/`。请勿把自己的文件放入这两个目录。
- **停用或卸载**。若开启了自动同步，先运行「自动同步.command」并输入 `停用`。再恢复内置前端，确认生效后即可移走项目目录。

## 运行方式与权限

看板按本地时间问候，优先使用 T3 当前登录账户的姓名或用户名。未提供时，桌面端使用同步前端时读取的 macOS 账户显示名。这个备用名称仅写入本机生成的前端目录，不要对外分发该目录。

仓库只提供侧栏、图标和同步工具。同步脚本从已安装的 T3 应用读取资源，校验后写入本地目录。自动同步会核验应用签名。它不会把生成的前端上传到 GitHub。

自定义前端可使用 T3 提供的工作区能力。部分文件与 Git 操作会通过当前工作区的独立终端执行 Python 或 Git 命令，取决于目标环境的工具与权限。操作前请核对当前工作目录和分支。在本机检测到 Winc 且允许使用终端时，侧栏优先用 Winc 打开外部文件，系统默认应用保持不变。

## 开发与许可

修改 [ui](ui/) 后运行 `/usr/bin/python3 sync.py`。需要单独验证时，可用 `--output` 指定项目外的空目录。只有修改玻璃组件时才需要 Node.js、npm 和网络，运行 `./glass/build.sh` 重新构建后再同步。

本项目由社区独立维护，采用 [MIT 许可](LICENSE)。组件版本与许可见[第三方声明](THIRD-PARTY-NOTICES.md)。

## 致谢

特别感谢 [YCode](https://github.com/yaibest/ycode) 为 T3 UI 的界面设计提供灵感。也感谢 T3 Code、Liquid Glass、React 和 Tailwind CSS。
