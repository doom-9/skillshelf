# SkillShelf 开发与交接

先读 [当前进度](docs/STATUS.md)，再看 [下一步](docs/ROADMAP.md)。这两页供开发者和 AI 助手共同使用。开始前检查 `git status --short --branch`，对照 `packages/package.json` 的完整版本和实际文件。当前工作区可能包含尚未提交的新源码，保留已有改动。

## 从哪里改

- 桌面界面只用 Native Shell（NSH）、TSX 和 Signals，入口在 [apps/desktop](apps/desktop/README.md)。优先 Apple 芯片 Mac 和 macOS 26+，保留系统窗口、键盘操作和 Liquid Glass 风格。Windows 11 后续复用同一套界面。README 和文档的图片放在 [docs/assets](docs/assets/)。
- 原生能力放在 `apps/desktop/ext/skillshelf-native`。共享引擎在 `packages/core`，请求和响应类型在 `packages/protocol`。修改 RPC 时同时核对 Rust 方法白名单、进程权限、引擎分发和界面调用，见 [架构与数据流](docs/architecture.md)。
- 保持中英文界面同步。修改源文案和 `apps/desktop/resources/en.json`，界面直接导入翻译表。`Preview.tsx` 是模拟数据入口，打包用 `App.tsx`。不手改 `.nsh/`、`target/` 或应用包内的文件。

## 保护用户数据

- 测试安装、删除、更新、中断和撤销时，使用临时主目录、临时项目或「设置 → 安装演示」。`make dev` 打开的应用会读取本机技能库，真实安装会改动磁盘。
- 安装前展示来源、实际共享工具、项目或全局范围、目标和文件变化。OpenCode 和 Codex 共用 `.agents/skills`。明确说明 Claude Code 入口是链接还是独立目录。敏感文件需额外确认。
- 保留外部管理的技能和原始导入目录。预览与安装不得执行第三方技能脚本。写入时复核来源、目录、链接及锁文件，保留备份、SQLite 历史和恢复检查点。出现冲突或进程中断时停止自动写入，不重放请求。

## 从仓库根目录运行

用 [桌面端指南](apps/desktop/README.md) 中锁定的工具版本。完整环境先运行 `make setup`。只改界面用 `make sample`，只读引擎用 `make core`。本机联调用 `make dev`，只构建用 `make build`。固定体验入口为 `build/desktop/SkillShelf Preview.app`，避免额外副本。日常调试无需制作 DMG。pnpm 工作区在 `packages/`。

| 改动范围 | 对应检查 |
| --- | --- |
| 交接文档或版本 | `make docs-check` |
| 引擎、协议、状态、构建脚本 | `make typecheck` 和 `make test-node`。单测可用 `node --test packages/core/test/install.test.ts` |
| 界面和交互 | `make ui-check`、`make ui-test-mac`，再按 [体验指南](docs/desktop-preview.md) 验证受影响流程 |
| Rust、打包、升级 | 先 `make build`，再 `make verify-mac`、`make verify-upgrade`。Rust 集成和三工具登记检查见 [复测命令](apps/desktop/README.md) |
| 发行安装包 | 按 [发布指南](docs/release.md) 执行 `make package` 和 `make verify-dmg`，核对 `dist/` 内的校验文件 |

## 每次交接前

1. 把已经实现的变化写在 [CHANGELOG.md](CHANGELOG.md) 对应版本。将实际执行的检查、环境、结果、跳过项和阻塞原因记入 [验收清单](docs/acceptance.md)。新版本各加一个置顶二级标题，标题末尾用完整版本号，下一段用一行纯文本概括。没有复验时明确写「待验证」。
2. 在 [路线图](docs/ROADMAP.md) 勾选有证据的任务，按优先级排列未完成项。更新 [进度页](docs/STATUS.md) 的仓库交付情况和风险。技术决策、命令和发布流程有变化时同步更新对应指南。
3. 运行 `make docs-sync` 汇总进度，再运行 `make docs-check` 并检查差异。汇总只改进度页标记之间的内容，引用两份记录的首段和路线图中第一条 `- [ ]` 任务。完整版本来自 `packages/package.json`，系统版本和构建号来自 `apps/desktop/nsh.json`。脚本不推断验收是否通过或版本是否发布。文档更新本身不需要升版。
4. 交接时说明本地、已提交、已推送和已发布的区别。仅在得到授权后提交、推送、打标签或发布。提交前检查 `git diff --cached --name-only` 和未跟踪文件，排除凭据、个人数据、缓存与构建物。根目录中英文 README 面向普通用户，只链接实际公开的下载。
