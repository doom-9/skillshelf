# SkillShelf 项目交接

SkillShelf 帮助普通用户在图形界面中查找、安装、共享、更新和撤销 AI 技能。当前优先交付 Apple 芯片 Mac 版，最低 macOS 26。Windows 11 适配尚未开始。

<!-- status:start -->

**开发版本**　`1.0.0-rc.2` · macOS 构建号 101

- [最近变更](../CHANGELOG.md)　Mac 客户端已统一到 NSH，日常开发只维护一个预览应用，发行时单独生成带拖拽布局的 DMG。
- [最近验收](acceptance.md)　2026-12-20 在 Apple 芯片 Mac、macOS 27.3 上通过 68 项 Node 测试、7 项 macOS 界面测试和 3 项 Rust 测试。DMG 隔离启动通过，正式签名、公证及独立设备验收待完成。
- [下一步](ROADMAP.md)　**RC3 · 首次安装与撤销**　用隔离样例走完「发现技能 → 确认范围 → 安装 → 操作记录 → 撤销」，记录用户最先卡住的位置。

<!-- status:end -->

## 先确认拿到的是哪一份代码

**2026-12-20 交接快照**　RC2 的 NSH 源码、构建脚本、测试和交接文档随同一次本地提交保存。本次仅提交到本地 `main`，未推送或发布。远端状态以下表的核对时间为准。

| 位置 | 此次核对结果 |
| --- | --- |
| 本地 `main` | `1.0.0-rc.2`，桌面入口为 `apps/desktop/App.tsx`，已移除旧 `apps/macos`。应用、DMG 和编译缓存按需在本机生成 |
| [远端 main 快照](https://github.com/doom-9/skillshelf/commit/24d0e0b39946ab8db2ace8e7899ba03b8c609f3c) | 提交前核对为 `24d0e0b`，版本为 `0.5.0-preview.1`，保留当时的 Swift 客户端 |
| [GitHub Releases](https://github.com/doom-9/skillshelf/releases) | 已公开 `v0.5.0-preview.1`。首页下载按钮对应这次发布。本地候选版未上传 |

如果拿到 Git 仓库，先运行 `git status --short --branch` 和 `git rev-parse --short HEAD`。无论以何种方式取得源码，都要检查 `package.json` 的版本和 `apps/desktop/nsh.json`、`apps/desktop/App.tsx`、`scripts/desktop.mjs` 是否齐全。只有旧版源码时，先取得完整工作副本或包含新文件及删除记录的授权提交。

## 第一次接手

1. 阅读 [开发约定](../AGENTS.md) 和 [工具版本及安装方式](../apps/desktop/README.md)。从仓库根目录执行下列命令。首次解析 Node 与 Rust 依赖时保持联网。

   ```sh
   pnpm install --frozen-lockfile --ignore-scripts
   pnpm docs:check
   pnpm typecheck
   pnpm test
   pnpm desktop check
   pnpm build
   pnpm verify:mac --isolated
   pnpm verify:upgrade
   ```

2. 成功后应有 `build/desktop/SkillShelf Preview.app`。最后两项分别验证隔离启动和当前引擎跨进程恢复。新工作区首次构建需要编译原生宿主，本次约 174 秒。日常运行 `pnpm dev` 构建并打开同一入口，缓存命中后约 3 秒看到窗口。制作 DMG 只在发行验收时进行。
3. 先按 [体验指南](desktop-preview.md) 在「设置 → 安装演示」完成一次安装和撤销。普通窗口会读取真实技能库，排查写入问题时使用隔离样例。读 [架构说明](architecture.md) 追踪一次确认写入，再从 [路线图](ROADMAP.md) 选择下一项。

## 哪些结论可以交给下一位开发者

| 范围 | 当前证据与限制 |
| --- | --- |
| 本地功能 | 技能库、搜索和分类、收藏、同名来源对比、安装与共享、更新、备份恢复及中英文界面已集成。功能演进见 [版本记录](../CHANGELOG.md) |
| 文件与客户端 | 隔离用例覆盖写入、撤销和恢复。三款客户端验证到本地登记，实际模型调用和不同用户配置仍需分别验证 |
| Mac 发行 | 已生成带自定义背景与「应用程序」链接的 DMG。只有临时签名，开发机未发现可用签名身份。仍缺 Developer ID、公证、Gatekeeper 下载验收和依赖许可复核 |
| 使用体验 | 独立干净 Mac、macOS 26 实机、VoiceOver、中文组合输入、真实目录面板及普通用户试用待补。开发机的沙盒检查只能覆盖其中一部分 |

历史估算和范围见 [开发计划](development-plan.md)，逐项结果见 [验收清单](acceptance.md)。交付源码、推送远端、公开下载是三个独立事件。交接时按 [更新步骤](../AGENTS.md) 刷新摘要，并重新核对上面的仓库快照。
