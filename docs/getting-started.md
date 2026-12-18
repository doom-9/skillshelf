# 在 Mac 上安装 SkillShelf

[返回首页](../README.md) · [English](getting-started.en.md) · [所有版本](https://github.com/doom-9/skillshelf/releases) · [反馈问题](https://github.com/doom-9/skillshelf/issues)

## 下载前

打开苹果菜单中的“关于本机”。芯片一栏应显示 Apple M 系列，macOS 版本需为 26 或更高。当前没有 Intel Mac 或 Windows 安装包。使用公开发行包无需登录 GitHub，也无需安装命令行工具。

## 安装

1. 从仓库首页点击“下载 Mac 版”，或在 [Releases](https://github.com/doom-9/skillshelf/releases) 的 Assets 下选择 `SkillShelf-macOS-arm64.dmg`。文件名以 `.sha256` 结尾的是校验文件，`Source code` 是源码压缩包。
2. 打开下载好的 DMG，把 SkillShelf 拖到右侧的“应用程序”。等待复制结束，推出左侧边栏中的 SkillShelf 磁盘映像。
3. 从访达的“应用程序”打开 SkillShelf，在“我的技能”中查看本机已有的技能。

## 首次打开出现安全提示

当前预览版只有临时签名，尚无 Apple Developer ID 签名和公证。macOS 可能提示无法验证开发者。只在你确认文件来自 `github.com/doom-9/skillshelf`、版本正确且信任该项目时继续。若你希望使用已公证的版本，请等待后续正式发行。

若 macOS 提示无法验证开发者，可在尝试打开后进入“系统设置 → 隐私与安全性”，查看系统是否为 **SkillShelf** 提供“仍要打开”，按系统提示决定是否放行这一个应用。无需关闭系统安全保护。若系统提示恶意软件、文件已损坏或校验不符，请停止安装，删除该下载并核对来源。受管理设备请联系管理员。

[Apple 关于安全打开 Mac App 的说明](https://support.apple.com/zh-cn/102445)

## 去哪里找新技能

当前预览版的搜索框只查本机技能。想找新技能，可以在浏览器打开 [skills.sh](https://www.skills.sh/)，在技能详情页点击作者的 GitHub 仓库链接。以 [web-design-guidelines](https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines) 为例，点击 `vercel-labs/agent-skills` 即可查看来源。安装前请先阅读技能说明。

1. 点击“添加技能” → “GitHub 仓库”，粘贴仓库首页地址，例如 `https://github.com/vercel-labs/agent-skills`，点击“读取仓库”。技能详情页地址和命令行安装指令无法直接使用。
2. 选中需要的技能，例如 `web-design-guidelines`。在“使用范围”中选择项目或“全局 · 所有项目”，再选择工具。OpenCode 和 Codex 共用一个目录，界面会将两者列为一组。
3. 点击“预览安装”，核对文件、项目和共享关系，再点击“确认安装”。如果已有技能文件夹，也可以在“添加技能”中选择“本地文件夹”。

## 我的技能会发生什么变化

- 启动时只读取标准技能目录和已添加的项目。预览安装时会准备临时副本，确认后才会写入使用范围内的技能目录。先选一个空白项目，可以减少与现有技能互相影响的机会。
- 本地浏览、安装与撤销可以离线使用。导入 GitHub 技能或手动检查更新时会访问公开仓库。GitHub API 暂时不可用时，应用可改用 GitHub 官方的默认分支归档。没有提交号时，使用文件内容摘要核对预览。
- 操作记录和备份在 `~/Library/Application Support/SkillShelf/`。说明见[安装与撤销](install-and-undo.md)和[更新、共享和恢复](maintenance.md)。界面展示工具的文件入口，实际加载由各工具决定。

## 升级与移除

升级前请完成或恢复未完成的操作，然后退出旧版。下载新的 DMG 并将应用拖到原位置，按提示替换。不要同时使用两个版本修改同一技能。应用内的“可用更新”检查的是技能，SkillShelf 本身通过 GitHub Releases 更新。

如果希望同时移除已安装的技能，请在退出前逐项确认移除。仅将 SkillShelf 拖进废纸篓会保留已安装的技能、项目、记录和备份。反馈问题时请隐藏个人路径、私有仓库名及密钥，不要上传操作数据库或完整技能目录。
