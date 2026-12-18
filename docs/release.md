# 构建与发布 Mac 安装包

[用户安装说明](getting-started.md) · [GitHub Releases](https://github.com/doom-9/skillshelf/releases) · [验收清单](acceptance.md)

以下步骤供维护者使用。普通用户可以从仓库首页直接下载 DMG。

## 准备环境

使用 Apple 芯片 Mac、macOS 26 或更高版本、支持 Swift 6.2 与 macOS 26 SDK 的 Xcode、`.node-version` 指定的官方 Node.js 发行包、`package.json` 指定的 pnpm 和 Python 3.11 以上版本。Node.js 安装目录需包含发行包的 `LICENSE`。Python 工具只用于生成 Finder 的磁盘映像布局，应用运行时不需要 Python。

```sh
pnpm install --frozen-lockfile --ignore-scripts
python3 -m venv build/dmg-tools
build/dmg-tools/bin/python -m pip install --only-binary=:all: --require-hashes -r scripts/dmg-requirements.txt
pnpm typecheck
pnpm test
```

`pnpm build:mac` 单独构建 `build/SkillShelf.app`。增加 `--versioned` 可输出到版本目录。`pnpm verify:mac --versioned` 会移出开发目录，清空 `PATH`，使用隔离主目录和临时项目执行原生验收。

## 构建 DMG

1. 在 `package.json` 中设置版本，预览版使用 `0.5.0-preview.1` 这样的格式。`Info.plist` 中的 `CFBundleShortVersionString` 取三段数字，`CFBundleVersion` 每次递增。同步更新[中文首页](../README.md)和[英文首页](../README.en.md)的下载按钮、文字链接、校验文件和发布页地址。
2. 预览版可以使用临时签名。正式版需事先在本机钥匙串安装 Developer ID Application 证书，并用 `xcrun notarytool store-credentials` 建立凭据配置。将证书完整名称放入环境变量 `SKILLSHELF_SIGN_IDENTITY`，将钥匙串配置名称放入 `SKILLSHELF_NOTARY_PROFILE`。请勿把密码、私钥、证书或令牌写入仓库。
3. 运行以下命令。正式版会分别提交应用和 DMG 到 Apple 公证，装订票据并检查系统评估结果。缺少凭据时正式版构建会停止。

```sh
pnpm package:mac
pnpm verify:dmg --online
```

构建物位于 `build/<版本>/`，文件名为 `SkillShelf-macOS-arm64.dmg` 和 `SkillShelf-macOS-arm64.dmg.sha256`。只读挂载后，验收脚本会检查应用程序链接、版本、架构、许可证和签名，从映像复制应用并在临时项目中测试。`--online` 额外验证公开 GitHub 仓库导入、更新、另存和撤销。省略该选项可离线验收。可选的 `--capture` 输出测试窗口至 `build/previews`，没有可用显示流时使用 AppKit 绘制窗口内容，系统玻璃合成效果可能有差异。

## 发布到 GitHub

发布前检查暂存内容、版本和最终文件校验值，确认没有用户目录、开发凭据、备份或构建产物进入 Git。源码通过提交和标签发布，DMG 与校验文件作为同一 Release 的附件。正式发布后避免替换已有附件，修订版使用新标签。

```sh
version=$(node -p 'require("./package.json").version')
git tag -a "v$version" -m "SkillShelf $version"
git push origin main "refs/tags/v$version"
gh release create "v$version" "build/$version/SkillShelf-macOS-arm64.dmg" "build/$version/SkillShelf-macOS-arm64.dmg.sha256" --verify-tag --draft --prerelease --title "SkillShelf $version" --notes-file "docs/releases/v$version.md"
```

以上命令适用于预览版。检查草稿后在 GitHub 发布。稳定版去掉 `--prerelease`，发布前完成开发者签名、公证及真机验收。预览版首页链接使用 `/releases/download/<标签>/<文件名>`，GitHub 的 `/releases/latest` 会跳过预览版。发布后从未登录的环境下载并核对 SHA-256。

### GitHub Actions

仓库的 **Actions → Mac preview DMG → Run workflow** 支持手动打包。默认只生成保留 7 天的测试构建物。若选中与 `package.json` 匹配的预览标签，并开启 `draft`，单独的发布任务会校验附件并生成预发布草稿。该工作流不会覆盖同名发行版，也不会自动公开草稿。正式版的签名与公证在持有证书的 Mac 上完成。

`package.json` 中的 `private` 仅用于防止误发布到 npm。源码在 GitHub 上按 MIT 许可公开。
