# SkillShelf Preview for macOS

[项目交接](../../docs/STATUS.md) · [架构与数据流](../../docs/architecture.md) · [维护约定](../../AGENTS.md)

仓库根目录用 `make` 调度完整应用，`apps/desktop` 是独立的 NSH 工程，`packages` 是 Node.js 工作区。普通用户请看[试用指南](../../docs/desktop-preview.md)。

## 只改界面

在完整仓库中使用 NSH 0.10.1、Xcode 和 Rust 1.100.1。界面直接导入 `resources/en.json`、`packages/package.json` 的版本和 `packages/protocol` 的类型，无需安装 Node.js 或 pnpm。Rust 原生扩展仍由 NSH 编译，`rust-toolchain.toml` 为 rustup 指定版本。

```sh
cd apps/desktop
nsh check
nsh test
nsh build
nsh run --auto-reload
```

`nsh.json` 默认启动 [Preview.tsx](Preview.tsx)。它先用模拟数据替换原生接口，再加载 [App.tsx](App.tsx)。侧栏显示「模拟数据」，不启动 Node 引擎，安装与撤销仅改变内存状态。根目录的 `make sample` 也走这个入口。要测试真实的访达操作、安装或升级，请用完整应用和隔离样例。

## 只改引擎

安装 Node.js 24.23.0 和 pnpm 12.29.0 后，从仓库根目录进入工作区。这里不需要 NSH、Rust 或 Xcode。

```sh
cd packages
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
pnpm build
pnpm dev
```

`pnpm check` 检查 Core 和协议类型并运行引擎测试。`pnpm build` 只将引擎和协议编译为 JS，输出到 `packages/dist`。`pnpm dev` 和根目录 `make core` 启动只读会话。它从标准输入逐行读取 JSON-RPC，按回车提交，按 Ctrl-D 退出。下面的请求会扫描本机技能库。只想试用隔离安装时，从 `packages` 运行 `pnpm demo`，发送 `engine.info` 或 `skills.list`。

```json
{"jsonrpc":"2.0","id":1,"method":"library.scan","params":{"projects":[]}}
```

## 本机构建

使用 Apple 芯片 Mac、macOS 26 或更新版本、Xcode、Node 24.23.0、pnpm 12.29.0、Rust 1.100.1 和 [NSH 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1)。Node 发行目录需包含 `LICENSE`。按[官方安装说明](https://nsh.dev/docs/installation)将完整的 NSH 发行包安装到 `~/.nsh`。脚本依次查找 `NSH_BIN` 指定的路径、`~/.nsh/bin/nsh` 和 `PATH` 中的 `nsh`，并检查版本。制作 DMG 使用系统工具和单独编译的 Rust 布局工具，详见[打包说明](../../docs/release.md)。

首次搭建请允许 pnpm 和 Cargo 下载依赖。通过 `rustup toolchain install 1.100.1 --profile minimal` 可以单独安装项目需要的 Rust 版本，无需切换系统默认值。显式设置的 `RUSTUP_TOOLCHAIN` 会覆盖项目默认版本。新工作区的 NSH 会生成 Rust 工作区和锁文件，即使本机有其他项目缓存，强制离线也可能解析失败。

```sh
make setup
make check
make dev
```

| 命令 | 用途 |
| --- | --- |
| `make setup` | 根据 `packages/pnpm-lock.yaml` 安装依赖，检查 NSH 和原生扩展 |
| `make dev` | 构建并打开 `build/desktop/SkillShelf Preview.app`，读取本机技能库。再次运行时请求该应用正常退出，写入期间会拒绝退出 |
| `make build` | 只构建完整应用。单独编译引擎用 `make core-build` |
| `make package` | 构建应用和 DMG，回读卷图标、背景、图标位置和应用程序链接，验证后写入 `dist/` 并附 SHA-256 文件 |
| `make verify-dmg` | 运行布局工具测试，核对校验文件，挂载映像并复制应用到临时目录进行隔离启动验收 |
| `make typecheck` | 检查 NSH 工程、引擎、协议和 TypeScript 工程脚本 |
| `make check` | 检查文档及类型，运行引擎、桌面状态、构建脚本和 NSH 测试 |
| `make clean` | 清除测试截图、NSH 临时输出和 `packages/dist`。保留应用、DMG、依赖和原生编译缓存 |
| `make docs-sync`、`make docs-check` | 从版本记录、验收结果和路线图汇总交接页，再只读校验文档 |

`scripts/` 中的 `.mts` 文件由 Node 24 直接执行。新增脚本使用可擦除的 TypeScript 类型，本地模块导入写全扩展名。在完整仓库的 `packages/` 下运行 `pnpm typecheck:scripts` 可单独检查脚本。[脚本配置](../../packages/tsconfig.scripts.json) 复用严格检查规则，不输出文件。

`scripts/desktop.mts` 明确用 `App.tsx` 打包，跳过模拟数据。NSH 生成原生宿主和图标，脚本把 Node、编译后的 Core 和协议、生产依赖及许可装入同一个应用。只有 Node 启用 JIT。`nsh.json` 记录系统显示版本和构建号。

`make dev` 每次构建并启动一次。首次构建、原生依赖或 Rust 代码变化时，重新编译原生宿主耗时较长。构建脚本默认通过 `xcrun` 查找 macOS SDK。显式切换 `SDKROOT` 或 Rust 编译选项也可能触发重新编译。

## 校验

```sh
make check
make ui-test-mac
make build
make verify-mac
make test-native
make verify-upgrade
```

安装了三个客户端后再执行 `make verify-clients`。制作安装包后执行 `make verify-dmg`。签名和公证条件见 [发布指南](../../docs/release.md)。

NSH 测试复用模拟数据入口，macOS 目标会把窗口截图写到 `apps/desktop/.nsh/screenshots/`。Rust 集成测试使用临时目录和内置引擎，设置 `SKILLSHELF_ONLINE=1` 时额外验证在线目录。`make verify-upgrade` 默认在当前包的不同进程间测试重启和恢复。`make verify-mac` 和 `make verify-dmg` 默认禁止访问开发工具、真实主目录和外网。上述写入测试均使用临时目录。
