# SkillShelf 架构与数据流

[当前进度](STATUS.md) · [开发约定](../AGENTS.md) · [桌面开发指南](../apps/desktop/README.md) · [产品需求](product-requirements.md)

## 从界面到磁盘

同一套 NSH 界面负责向用户解释选择和影响。Rust 负责系统交互、进程启动与请求分派。内置 Node.js 引擎负责读取、核对和执行技能操作。应用通过子进程管道通信，无需本地 HTTP 服务或用户安装开发工具。

```mermaid
flowchart TD
  UI[NSH 窗口与 TSX 组件] --> State[Signals 与用户确认]
  State --> Shelf[Rust 原生模块 Shelf]
  Shelf --> OS[目录选择、访达、偏好]
  Shelf -->|逐行 JSON-RPC| Router{方法白名单}
  Router --> Library[扫描与对比]
  Router --> Market[搜索与榜单]
  Router --> Installer[来源核对、安装与维护]
  Router --> Demo[安装演示]
  Library -->|读取| Disk[技能目录、链接与历史]
  Installer -->|确认后变更技能| Disk
  Installer --> Journal[SQLite 检查点与备份]
  Demo --> Temp[临时项目]
```

### 按问题找到代码

| 想查什么 | 起点 | 接着看 |
| --- | --- | --- |
| 导航、搜索、列表或网格 | [App.tsx](../apps/desktop/App.tsx)、[library.tsx](../apps/desktop/src/library.tsx) | [domain.ts](../apps/desktop/src/domain.ts) 的过滤和项目优先级，[library.ts](../packages/core/library.ts) 的磁盘扫描 |
| 发现、设置、操作记录 | [pages.tsx](../apps/desktop/src/pages.tsx) | [state.ts](../apps/desktop/src/state.ts) 的 `browse`、`inspect`、`checkApp`。应用版本检查直接查询 GitHub Releases，技能更新由安装引擎处理 |
| 安装预览与确认 | [install.tsx](../apps/desktop/src/install.tsx)、[dialogs.tsx](../apps/desktop/src/dialogs.tsx) | `state.ts` 的 `preview`、`confirm` 和 `rpc`，再查 [安装请求](../packages/core/install/rpc.ts) |
| 原生对话框、偏好、进程异常 | [native.ts](../apps/desktop/src/native.ts)、[lib.rs](../apps/desktop/ext/skillshelf-native/src/lib.rs) | [preferences.rs](../apps/desktop/ext/skillshelf-native/src/preferences.rs)、[engine.rs](../apps/desktop/ext/skillshelf-native/src/engine.rs) |
| 请求类型、响应与错误 | [packages/protocol](../packages/protocol/index.ts) | Rust `route` 白名单和下表相应入口。每个进程只接受自己的方法 |
| 翻译、图标、签名或安装包 | [resources](../apps/desktop/resources)、[nsh.json](../apps/desktop/nsh.json) | [应用构建](../scripts/desktop.mts)、[磁盘映像](../scripts/dmg.mts)、[访达布局](../scripts/dmg-layout/src/main.rs) |

### 四个会话为什么分开

Rust 按需启动 `Contents/Helpers/node`。每个会话串行处理请求，清空继承环境并显式设置所需路径。启动应用时只需要扫描引擎，搜索结果本身没有写入技能的权限。

| 会话 | 方法和入口 | 边界 |
| --- | --- | --- |
| Library | `library.scan`、`library.compare` → [main.ts](../packages/core/main.ts) 加 `--library` | 只读。对比使用上次扫描结果，文件已变化时要求重新扫描 |
| Market | `market.search`、`market.browse` → [discovery.ts](../packages/core/discovery.ts)、[directory.ts](../packages/core/directory.ts) | 临时主目录，文件读取限于内置引擎。联网访问 skills.sh，页面格式变化可能影响分类及榜单 |
| Installer | `market.inspect`、`source.*`、`install.*`、`manage.*`、`update.*`、`undo.*`、`history.list`、`storage.*` → [install/rpc.ts](../packages/core/install/rpc.ts) | 有真实文件读写能力。详情由此进程核对，便于将来源摘要和预览绑定。预览票据留在签发进程中 |
| Demo | `demo.*` 去除前缀 → [main.ts](../packages/core/main.ts)、[lab.ts](../packages/core/lab.ts) | 重定向到带标记的临时目录，使用预置技能和项目 |

标准输入输出使用 JSON-RPC 2.0，每行一个消息。Rust 校验响应编号、协议、结果或错误字段和 32 MiB 帧上限。安装会话超时为 80 秒，其他会话为 20 秒。断开后丢弃会话。若写入结果未知，先检查历史，再决定是否恢复或重新预览。

## 追踪一次安装与撤销

1. **读取来源。** [source.ts](../packages/core/install/source.ts) 在临时目录准备本地或公开仓库内容，借助 Vercel `skills` 解析候选。打开市场详情后，预览会复查仓库、名称和内容摘要。技能中的脚本不参与安装。
2. **预览。** 选择工具组、全局或项目范围。`install.preview` 在 [transaction.ts](../packages/core/install/transaction.ts) 中生成计划，界面展示目录、链接、影响范围、替换和敏感文件。预览或取消不会把技能写入目标。
3. **确认。** `install.apply` 核对当前计划的票据和敏感文件确认。`commit` 再次核对来源、最新记录、目标、链接及锁文件。写入前记录操作状态，必要时备份旧内容，分阶段暂存、替换、更新链接及来源记录，最后核对实际结果。写入期间界面拦截普通退出请求。
4. **维护。** [updates.ts](../packages/core/install/updates.ts) 区分远程变化和本地编辑。`update.preview` 生成的计划走 `install.apply`。解除共享、重新共享和移除由 [maintenance.ts](../packages/core/install/maintenance.ts) 规划，走 `manage.preview` 和 `manage.apply`。
5. **撤销或恢复。** 正常撤销走 `undo.preview` 和 `undo.apply`。中断后由 [recovery.ts](../packages/core/install/recovery.ts) 核对检查点，再通过 `manage.preview` 的 `recover` 操作确认。若目标后来被编辑，保留用户改动，避免直接覆盖。备份清理有独立的检查和确认票据，见 [storage.ts](../packages/core/install/storage.ts)。

## 数据在哪里

下表列出默认路径。全局范围以主目录为基准，项目范围以用户选择的项目为基准。读取工具配置时还需考虑 `XDG_CONFIG_HOME`、`CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。扫描到的入口不一定由本应用管理。

| 数据 | 位置与约束 |
| --- | --- |
| OpenCode 与 Codex 共享组 | `.agents/skills/<名称>/` 存放实际文件。额外选择 Claude Code 时，`.claude/skills/<名称>` 指向它 |
| 只选 Claude Code | 默认在 `.claude/skills/<名称>/` 放实际文件。其他工具也可能读取这个目录。不能根据勾选状态推断隔离性 |
| 来源记录 | 全局 `~/.agents/.skill-lock.json`，项目 `skills-lock.json`。保存原有内容和元数据，保护其他工具写入的条目 |
| 安装历史与备份 | `~/Library/Application Support/SkillShelf/installs.sqlite` 记录操作、检查点和更新检查。同目录的 `backup-<操作 ID>` 保存备份。读取不存在的历史不会建库，见 [history.ts](../packages/core/install/history.ts) |
| Mac 偏好 | UserDefaults 优先读取 `io.github.doom-9.SkillShelf.preview`，缺失时兼容 `io.github.doom-9.SkillShelf`。仅项目列表还会回读 `local.skillshelf.lab`。新值只写当前域 |

## 构建和平台边界

根目录的 [Makefile](../Makefile) 统一调度两个工程。`apps/desktop` 由 NSH 直接编译，`packages` 由 pnpm 管理 Core 和协议。界面只读协议类型、版本和翻译 JSON，运行时操作走上面的 Rust 和 JSON-RPC 通道。

Node 24 直接运行 `scripts/` 中的 TypeScript ES 模块。[脚本检查](../packages/tsconfig.scripts.json) 使用 `module: Preserve`，让桌面状态测试可以导入独立 NSH 工程中的 `domain.ts`。检查只读源码，[引擎编译](../packages/tsconfig.build.json) 仍使用 `NodeNext`，应用内不包含工程脚本。

`make sample` 和 `nsh run` 从 [Preview.tsx](../apps/desktop/Preview.tsx) 注入内存数据，再加载同一套界面。`make core` 单独启动只读扫描引擎。开发者可分别修改两边，无需同时启动。

`make dev` 和 `make build` 明确从 [App.tsx](../apps/desktop/App.tsx) 构建原生 `.app`。脚本加入 Node、编译后的引擎与协议、生产依赖和许可，签名并验证后替换固定入口。只有 `make dev` 会请求本工作区的预览应用正常退出并重启。

`make package` 由 TypeScript 调用系统工具创建映像、复制应用并添加 `/Applications` 链接。独立 Rust 工具读取挂载卷和背景文件的实际标识，写入 `.DS_Store`。压缩后重新只读挂载并核对布局。工具及其依赖只在制作和验证 DMG 时编译，不进入应用或安装包。命令和证书配置见[发布指南](release.md)。

Mac 界面采用 NSH 原生窗口和控件。运行 `make sample` 可对照[界面规范](mac-design.md)检查交互。Windows 可复用 TSX、协议和引擎业务规则，AppKit、UserDefaults、目录联接、数据目录、子进程路径及安装包仍需平台适配和验收，见 [路线图](ROADMAP.md)。
