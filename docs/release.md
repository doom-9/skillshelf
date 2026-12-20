# 构建与发布 Mac 安装包

[当前进度](STATUS.md) · [用户安装说明](getting-started.md) · [GitHub Releases](https://github.com/doom-9/skillshelf/releases) · [验收清单](acceptance.md)

以下步骤供维护者使用。普通用户可以从仓库首页直接下载 DMG。

## 准备环境

使用 Apple 芯片 Mac、macOS 26 或更高版本、Xcode 命令行工具、Rust 1.100.1、[Native Shell 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1)、`.node-version` 指定的官方 Node.js 发行包、`package.json` 指定的 pnpm 和 Python 3.11 以上版本。Node.js 安装目录需包含发行包的 `LICENSE`。NSH 的安装路径和配置见[桌面客户端说明](../apps/desktop/README.md)。Python 工具只用于生成 Finder 的磁盘映像布局，应用运行时不需要 Python。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm docs:check
pnpm typecheck
pnpm test
pnpm desktop check
pnpm desktop test --target macos --headless
```

`pnpm build` 生成 `build/desktop/SkillShelf Preview.app`，`pnpm dev` 还会打开该应用。`pnpm verify:mac` 将它复制到开发目录外，清空 `PATH`，在临时主目录内检查启动和只读引擎。

首次执行 `pnpm package:mac` 会在 `~/Library/Caches/SkillShelf/dmg-tools/` 准备独立 Python 环境，联网安装 `scripts/dmg-requirements.txt` 中锁定版本和哈希的依赖。之后复用缓存。可通过 `SKILLSHELF_PYTHON` 指定支持 `venv` 的 Python 3.11 或更高版本。日常运行与构建无需该环境。

## 构建 DMG

1. 在根 `package.json` 的 `version` 设置完整版本号，例如 `1.0.0-rc.2`。`apps/desktop/nsh.json` 的 `version` 只取三段数字，`build` 每次递增。准备发布时同步更新[中文首页](../README.md)和[英文首页](../README.en.md)的下载按钮、校验文件和发布页地址。
2. 预览版可以使用临时签名。正式版需事先在本机钥匙串安装 Developer ID Application 证书，并用 `xcrun notarytool store-credentials` 建立凭据配置。将证书完整名称放入环境变量 `SKILLSHELF_SIGN_IDENTITY`，将钥匙串配置名称放入 `SKILLSHELF_NOTARY_PROFILE`。请勿把密码、私钥、证书或令牌写入仓库。
3. 运行以下命令。正式版会分别提交应用和 DMG 到 Apple 公证，装订票据并检查系统评估结果。缺少凭据时正式版构建会停止。

```sh
pnpm package:mac
pnpm verify:dmg
```

构建物位于 `dist/`，文件名为 `SkillShelf-macOS-arm64.dmg` 和 `SkillShelf-macOS-arm64.dmg.sha256`。每次打包更新同一对文件。只读挂载后，验收脚本检查应用程序链接、版本、架构、图标、许可证和签名，从映像复制应用并验证启动。界面截图由 NSH 的 macOS 测试生成。联网测试通过 Rust 集成用例验证 skills.sh 搜索、GitHub 详情与安装预览。

应用手动查询此仓库最近 100 条公开发行记录。标签须为 `v主版本.次版本.修订号`，预发布版本追加 `-preview.序号` 或 `-rc.序号`。仅识别发布状态与标签匹配且已上传上述 Mac 安装包的发行版。应用使用仓库、校验过的标签和固定文件名拼出下载地址。

### 兼容性回归

打包后可从根目录运行以下检查。默认离线验收和沙盒验收分别执行。联网验收需要 skills.sh 和 GitHub 可用。

```sh
pnpm verify:dmg
pnpm verify:dmg --isolated
SKILLSHELF_ONLINE=1 cargo +1.100.1 test --locked --manifest-path apps/desktop/ext/skillshelf-native/Cargo.toml -- --include-ignored
pnpm verify:clients
pnpm verify:upgrade
```

`verify:clients` 需要开发机已安装 OpenCode、Codex 和 Claude Code，使用临时配置查询本地技能登记结果。`verify:upgrade` 默认使用当前应用包验证跨进程历史和中断恢复。传入可信的旧应用包路径时，先核对签名，再运行其中的内置引擎创建隔离数据，最后用当前引擎检查升级。两项检查都不会随安装包分发。验收范围见[验收清单](acceptance.md)。

## 发布到 GitHub

发布前按 [交接步骤](../AGENTS.md) 更新版本记录、验收结果和计划，运行 `pnpm docs:sync` 和 `pnpm docs:check`。手动触发的 Mac 预览工作流也会检查交接文档。准备 `docs/releases/v<完整版本号>.md` 并核对下载地址。检查暂存内容、版本和最终文件校验值，确认没有用户目录、开发凭据、备份或构建产物进入 Git。源码通过提交和标签发布，DMG 与校验文件作为同一 Release 的附件。正式发布后避免替换已有附件，修订版使用新标签。

```sh
version=$(node -p 'require("./package.json").version')
git tag -a "v$version" -m "SkillShelf $version"
git push origin main "refs/tags/v$version"
gh release create "v$version" dist/SkillShelf-macOS-arm64.dmg dist/SkillShelf-macOS-arm64.dmg.sha256 --verify-tag --draft --prerelease --title "SkillShelf $version" --notes-file "docs/releases/v$version.md"
```

以上命令适用于预览版。检查草稿后在 GitHub 发布。稳定版去掉 `--prerelease`，发布前完成开发者签名、公证及真机验收。预览版首页链接使用 `/releases/download/<标签>/<文件名>`，GitHub 的 `/releases/latest` 会跳过预览版。发布后从未登录的环境下载并核对 SHA-256。

### GitHub Actions

仓库的 **Actions → Mac preview DMG → Run workflow** 支持手动打包。默认只生成保留 7 天的测试构建物。开发期间，中英文首页仍指向同一份已公开的安装包。若选中与 `package.json` 匹配的预览标签，并开启 `draft`，工作流还会要求首页下载链接匹配该版本。单独的发布任务会校验附件并生成预发布草稿。该工作流不会覆盖同名发行版，也不会自动公开草稿。正式版的签名与公证在持有证书的 Mac 上完成。

`package.json` 中的 `private` 仅用于防止误发布到 npm。源码在 GitHub 上按 MIT 许可公开。
