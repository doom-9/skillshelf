# SkillShelf · Native Shell 桌面客户端

2026-12-19 · [当前进度](STATUS.md) · [架构与数据流](architecture.md) · [体验指南](desktop-preview.md) · [验收清单](acceptance.md) · [构建与测试](../apps/desktop/README.md)

从 `1.0.0-rc.2` 起，桌面界面统一维护在 `apps/desktop`，框架固定为 [Native Shell 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1)。Mac 优先，Windows 11 沿用相同的 TSX 组件和状态逻辑。Windows 系统适配、安装包和实机验证尚待完成。

## 已完成的迁移

| 阶段 | 交付内容 |
| --- | --- |
| 0.10 | macOS 单窗口、原生目录选择、三栏技能库、虚拟列表与网格、搜索、项目继承、来源对比和快捷键 |
| 0.11 | 在线搜索、12 个分类、双榜、收藏、最近浏览、语言和主题切换、手动软件更新 |
| 0.12 | 本地目录、GitHub、发现页和独立副本安装，工具与范围选择、变更预览、敏感文件确认、历史和撤销 |
| 0.13 | 更新、共享、移除、异常恢复、备份管理和隔离演示 |
| RC1 | 集成 Mac 应用和 DMG，验证已有操作历史，使用独立预览标识 |
| RC2 | 移除旧客户端及其工具链，统一版本、构建、打包和验证入口。开发目录只保留一份可运行的应用 |

## 维护边界

- `App.tsx` 和 `src/` 负责 NSH 窗口、菜单、交互、主题、状态以及提示文案。TSX 使用 `packages/protocol` 的类型，中文界面文案和历史引擎提示的英文翻译由 `resources/en.json` 提供。
- `ext/skillshelf-native/` 处理原生目录面板、访达定位、Mac 偏好与子进程。选择目录只读取路径，支持空目录和超过 100 个文件的项目。Rust 按字节读取 JSON-RPC 帧，校验协议与请求编号，限制单帧 32 MiB。扫描和对比使用同一进程。超时或断开后禁止自动重放写请求。
- `packages/core` 提供随包 Node.js 引擎。扫描、发现、安装和演示的权限分离。第三方技能不在浏览或安装过程中执行。安装只接受用户核对过的内容与目标，来源变化或确认票据失效需要重新预览。
- 保持 `io.github.doom-9.SkillShelf.preview`，继续读取旧偏好中的工作空间、设置、收藏、最近浏览和引导状态。新偏好只写当前域。沿用 `~/Library/Application Support/SkillShelf/installs.sqlite` 和操作备份。移除旧应用不会删除已有技能，也不会撤销用户已确认的操作。
- `scripts/desktop.mts` 从同一套源码生成应用与 DMG，使用 `resources/` 中的图标、安装背景和 Node 签名权限。旧引擎仅在显式指定可信的历史应用包时用来生成升级测试数据。日常开发和验收只需要当前包。

## 后续验收

1. 独立干净 Mac 与 macOS 26 实机验证首次启动、目录权限、输入法、VoiceOver 和键盘焦点。使用实际项目对照冷启动和空闲内存。
2. 正式发布前完成 Developer ID 签名、公证、Gatekeeper、依赖许可检查和普通用户验收。公开下载信息见[发布说明](release.md)。
3. Windows 11 使用 [NSH Windows 后端](https://nsh.dev/docs/windows)，验证普通账户下的路径、链接和文件占用、输入法、菜单、引擎进程和安装包。

[NSH 工程结构](https://nsh.dev/docs/project-structure) · [Rust 原生模块](https://nsh.dev/docs/nshm) · [权限](https://nsh.dev/docs/sandbox-and-capabilities) · [测试](https://nsh.dev/docs/testing-and-trace) · [打包](https://nsh.dev/docs/packaging)
