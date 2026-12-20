# SkillShelf 项目交接

SkillShelf 帮助普通用户在图形界面中查找、安装、共享、更新和撤销 AI 技能。当前优先交付 Apple 芯片 Mac 版，最低 macOS 26。Windows 11 适配尚未开始。

<!-- status:start -->

**开发版本**　`1.0.0-rc.2` · macOS 构建号 101

- [最近变更](../CHANGELOG.md)　11 个工程脚本已迁移到 TypeScript。Node 24 直接运行脚本，Make 和两份 CI 工作流都包含严格类型检查。
- [最近验收](acceptance.md)　2026-12-20 在 Apple 芯片 Mac、macOS 27.3 上，11 个工程脚本通过严格类型检查。69 项 Node 测试、7 项 macOS 界面测试、3 项 Rust 测试及应用和 DMG 隔离启动均通过。
- [下一步](ROADMAP.md)　**RC3 · 首次安装与撤销**　用隔离样例走完「发现技能 → 确认范围 → 安装 → 操作记录 → 撤销」，记录用户最先卡住的位置。

<!-- status:end -->

## 先确认拿到的是哪一份代码

**2026-12-20 交接快照**　11 个工程脚本已改用 TypeScript。源码交接需包含 `scripts/` 下的 `.mts` 文件、`packages/tsconfig.scripts.json` 和迁移后的 `docs/assets/`。沿用 RC2 版本号，重新生成了本地临时签名安装包。

| 位置 | 此次核对结果 |
| --- | --- |
| 本地工作区 | `1.0.0-rc.2`，模拟数据入口为 `apps/desktop/Preview.tsx`，完整应用入口为 `apps/desktop/App.tsx` |
| 工程整理基线 | 网页原型清理与脚本迁移基于 `0da12f9`。用 `git status --short --branch` 核对工作区和分支状态 |
| [GitHub Releases](https://github.com/doom-9/skillshelf/releases) | 首页下载按钮仍指向 `v0.5.0-preview.1`。本次没有上传候选版 |

如果拿到 Git 仓库，先运行 `git status --short --branch` 和 `git rev-parse --short HEAD`。检查 `packages/package.json` 中的版本，并确认 `Makefile`、`apps/desktop/nsh.json`、两个桌面入口和 `scripts/desktop.mts` 齐全。

## 第一次接手

1. 阅读 [开发约定](../AGENTS.md) 和 [工具版本及安装方式](../apps/desktop/README.md)。从仓库根目录执行下列命令。首次解析 Node 与 Rust 依赖时保持联网。

   ```sh
   make setup
   make check
   make ui-test-mac
   make build
   make verify-mac
   make test-native
   make verify-upgrade
   ```

2. 成功后应有 `build/desktop/SkillShelf Preview.app`。日常运行 `make dev` 构建并打开同一入口。只改界面可跳过 Node 依赖安装，直接 `make sample`。只改引擎可在 `packages/` 中单独安装依赖和测试。详见[分开开发](../apps/desktop/README.md)。
3. 先按 [体验指南](desktop-preview.md) 在「设置 → 安装演示」完成一次安装和撤销。普通窗口会读取真实技能库，排查写入问题时使用隔离样例。读 [架构说明](architecture.md) 追踪一次确认写入，再从 [路线图](ROADMAP.md) 选择下一项。

## 哪些结论可以交给下一位开发者

| 范围 | 当前证据与限制 |
| --- | --- |
| 本地功能 | 技能库、搜索和分类、收藏、同名来源对比、安装与共享、更新、备份恢复及中英文界面已集成。功能演进见 [版本记录](../CHANGELOG.md) |
| 文件与客户端 | 隔离用例覆盖写入、撤销和恢复。三款客户端验证到本地登记，实际模型调用和不同用户配置仍需分别验证 |
| Mac 发行 | 制作 DMG 仍需 Python 和 `dmgbuild`，普通构建和应用运行无需 Python。当前只有临时签名，仍缺 Developer ID、公证、Gatekeeper 下载验收和依赖许可复核 |
| 使用体验 | 独立干净 Mac、macOS 26 实机、VoiceOver、中文组合输入、真实目录面板及普通用户试用待补。开发机的沙盒检查只能覆盖其中一部分 |

历史估算和范围见 [开发计划](development-plan.md)，逐项结果见 [验收清单](acceptance.md)。交付源码、推送远端、公开下载是三个独立事件。交接时按 [更新步骤](../AGENTS.md) 刷新摘要，并重新核对上面的仓库快照。
