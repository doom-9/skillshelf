<p align="center"><img src="docs/assets/app-icon.png" width="96" height="96" alt=""></p>
<h1 align="center">SkillShelf</h1>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center">在 Mac 上集中管理 OpenCode、Codex 和 Claude Code 的技能，无需打开终端。</p>

<p align="center">
  <a href="https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg"><img src="docs/assets/download-mac.svg" width="264" height="54" alt="下载 SkillShelf Mac 版 DMG"></a>
</p>
<p align="center">
  Apple 芯片（M 系列） · macOS 26 或更高版本 · 中文界面<br>
  <a href="https://github.com/doom-9/skillshelf/releases/tag/v0.5.0-preview.1">0.5.0 预览版 1</a> · <a href="https://github.com/doom-9/skillshelf/releases">所有版本</a> · <a href="https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg.sha256">SHA-256 校验文件</a>
</p>

> [!IMPORTANT]
> 当前预览版尚无 Developer ID 签名，也未通过 Apple 公证。首次打开时，macOS 可能提示无法验证开发者。请先确认下载来源并阅读[首次打开说明](docs/getting-started.md)。

![SkillShelf 技能库，右侧显示哪些 AI 工具共用同一份技能文件](docs/assets/screens/native-maintenance.png)

## 用 SkillShelf 管理技能

- **查找已有技能**　按工具或项目筛选，遇到同名技能时可以对比来源和文件位置。
- **安装新技能**　拖入本地文件夹，或粘贴公开 GitHub 仓库地址。安装前可以选择仅用于当前项目，或让所有项目都能使用。
- **管理共享**　查看哪些工具共用同一份文件。解除 Claude Code 的共享链接后，OpenCode 和 Codex 仍可使用原文件。
- **更新与还原**　更新前可以查看差异，保留本地修改并另存新版。通过 SkillShelf 移除的技能，可以在“操作记录”里还原。

浏览技能库不会改动已有文件。SkillShelf 只管理由它安装的技能，其他来源的技能保持只读。

## 安装到 Mac

1. [下载 DMG 安装包](https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg)，双击打开。
2. 把 **SkillShelf** 拖到右侧的 **应用程序** 文件夹。
3. 复制完成后推出磁盘映像，从“应用程序”打开 SkillShelf。

无需登录 GitHub，也无需另装 Node.js 或 Git。

[使用指南与常见问题](docs/getting-started.md) · [反馈问题](https://github.com/doom-9/skillshelf/issues) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.md)
