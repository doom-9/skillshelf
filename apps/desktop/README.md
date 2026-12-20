# SkillShelf Preview for macOS

[项目交接](../../docs/STATUS.md) · [架构与数据流](../../docs/architecture.md) · [维护约定](../../AGENTS.md)

`apps/desktop` 是唯一桌面客户端。界面用 Native Shell（NSH）和 TSX，原生操作集中在 `ext/skillshelf-native`，业务引擎和协议位于 `packages/core` 和 `packages/protocol`。开发命令从仓库根目录运行。[试用指南](../../docs/desktop-preview.md)面向使用者。

## 本机构建

使用 Apple 芯片 Mac、macOS 26 或更新版本、Xcode、Node 24.23.0、pnpm 12.29.0、Rust 1.100.1 和 [NSH 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1)。Node 发行目录需包含 `LICENSE`。按[官方安装说明](https://nsh.dev/docs/installation)将完整的 NSH 发行包安装到 `~/.nsh`。脚本依次查找 `NSH_BIN` 指定的路径、`~/.nsh/bin/nsh` 和 `PATH` 中的 `nsh`，并检查版本。只有制作 DMG 才需要 Python，详见[打包说明](../../docs/release.md)。

首次搭建请允许 pnpm 和 Cargo 下载依赖。通过 `rustup toolchain install 1.100.1 --profile minimal` 可以单独安装项目需要的 Rust 版本，无需切换系统默认值。显式设置的 `RUSTUP_TOOLCHAIN` 会覆盖项目默认版本。新工作区的 NSH 会生成 Rust 工作区和锁文件，即使本机有其他项目缓存，强制离线也可能解析失败。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm docs:check
pnpm dev
```

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 复用 NSH 编译缓存，构建并打开 `build/desktop/SkillShelf Preview.app`。再次执行会请求当前项目的预览应用正常退出，再打开新版本。安装、撤销或清理备份正在写入文件时，应用会拒绝退出，等操作结束后可重新执行 |
| `pnpm build` | 只构建该应用，保留 `build:mac` 和 `build:desktop` 别名 |
| `pnpm package:mac` | 构建当前应用，在 `dist/` 生成一份 DMG 和对应的 SHA-256 文件。也可使用 `package:desktop` |
| `pnpm test` | 运行引擎、桌面状态和构建脚本测试 |
| `pnpm clean` | 清除测试截图、测试中间文件、生成的翻译模块和临时引擎输出。保留可运行应用、DMG、工具和原生编译缓存 |
| `pnpm docs:sync`、`pnpm docs:check` | 从版本记录、验收结果和路线图汇总交接页，再只读校验文档。两者都可离线执行 |

`scripts/desktop.mjs` 从根 `package.json` 的 `version` 和 `resources/en.json` 生成 `src/generated.ts`。`nsh.json` 记录系统显示版本和构建号。`resources/` 也存放 Node 权限、标准与候选版图标及两种分辨率的 DMG 背景。NSH 生成应用图标，打包脚本加入内置 Node、生产依赖、许可和编译后的引擎。只对 Node 启用 JIT。

`pnpm dev` 每次构建并启动一次，完整流程使用应用内的引擎。需要热更新的界面试验可用 `pnpm desktop run tests/Fixture.tsx --auto-reload` 加载合成数据。首次构建、原生依赖或 Rust 代码变化时，重新编译原生宿主耗时较长。构建脚本默认通过 `xcrun` 查找 macOS SDK。显式切换 `SDKROOT` 或 Rust 编译选项也可能触发重新编译。

## 校验

```sh
pnpm typecheck
pnpm test
pnpm desktop check
pnpm build
pnpm verify:mac --isolated
pnpm desktop test
pnpm desktop test --target macos --headless
cargo +1.100.1 test --locked --manifest-path apps/desktop/ext/skillshelf-native/Cargo.toml -- --include-ignored
pnpm verify:upgrade
```

安装了三个客户端后再执行 `pnpm verify:clients`。制作安装包后执行 `pnpm verify:dmg` 和 `pnpm verify:dmg --isolated`。签名和公证条件见 [发布指南](../../docs/release.md)。

NSH 测试通过专用入口注入合成数据，macOS 目标会把窗口截图写到 `apps/desktop/.nsh/screenshots/`。单独的 Rust 集成测试使用临时目录和实际的内置引擎，设置 `SKILLSHELF_ONLINE=1` 时额外验证 `skills.sh` 搜索、GitHub 详情与内容预览。客户端检查需要本机的三个 CLI。`verify:upgrade` 默认在当前包的不同进程间测试重启和恢复。若提供可信历史应用包路径，测试只使用其中的引擎生成旧数据，再由当前引擎读取。`--isolated` 会禁止访问开发工具、真实主目录和外网。上述写入测试均使用临时目录。
