<p align="center"><img src="design/app-icon.png" width="104" height="104" alt=""></p>
<h1 align="center">SkillShelf</h1>
<p align="center">在 Mac 上安装、共享和管理 OpenCode、Codex 与 Claude Code 技能。全程无需终端。</p>
<p align="center">
  <a href="https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg"><img src="design/download-mac.svg" width="264" height="54" alt="直接下载 SkillShelf Mac 预览版 DMG"></a>
</p>
<p align="center">
  Apple 芯片（M 系列） · macOS 26 或更高版本 · 中文界面<br>
  <a href="https://github.com/doom-9/skillshelf/releases/tag/v0.5.0-preview.1">0.5.0 预览版 1</a> · <a href="https://github.com/doom-9/skillshelf/releases">所有版本</a> · <a href="https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg.sha256">SHA-256</a> · <a href="LICENSE">MIT 许可</a>
</p>

> [!IMPORTANT]
> **预览版尚未通过 Apple 公证。** 本版使用本地临时签名，没有 Developer ID 签名。macOS 首次打开时可能拦截。请先确认下载来源和版本，查看[首次打开说明](docs/getting-started.md)。

## 下载和安装

1. [点击下载 SkillShelf-macOS-arm64.dmg](https://github.com/doom-9/skillshelf/releases/download/v0.5.0-preview.1/SkillShelf-macOS-arm64.dmg)。应用已包含运行环境，无需安装 Node.js、Git 或开发工具。
2. 双击打开 DMG，把 **SkillShelf** 拖到右侧的 **应用程序** 文件夹。复制完成后推出磁盘映像。
3. 从“应用程序”打开 SkillShelf。第一次可以点“安装测试”，用临时项目体验安装和撤销。

![SkillShelf 显示订单周报在三个工具之间的共享关系，使用演示数据](design/screens/native-maintenance.png)

技能库扫描保持只读。维护功能仅用于能核实安装记录的技能。应用不会在安装时执行技能中的脚本。把技能交给 AI 工具使用前，请先检查来源和内容。

**[首次使用与常见问题](docs/getting-started.md) · [反馈问题](https://github.com/doom-9/skillshelf/issues) · [源码构建与发布](docs/release.md)**

## 使用 Mac 技能库

1. “我的技能”列出标准目录下的用户技能。使用 `⌘F` 查找名称或 ID，`⌘R` 重新扫描，工具栏可以切换列表与网格。
2. 点击“需要关注”，再选中有同名冲突的技能。点击“比较来源与位置”，查看各工具预计读取的文件、说明、内容摘要和快捷链接。可以复制路径或在访达中定位。
3. 点击“工作空间”旁的加号或按 `⌘O` 选择项目。左侧项目视图包括项目专用技能和全局技能。右键移除项目只会更改侧栏列表。
4. 查看[扫描规则和验证记录](docs/read-only-library.md)，了解工具图标、虚线、同名来源和未检查目录的含义。

### 试用真实安装与撤销

1. 按 `⌘O` 选择一个空白体验文件夹，按 `⌘N` 打开“添加技能”。如果你已下载源码，也可以选择 [examples/体验项目](examples/体验项目)，把 [订单周报](examples/本地技能/订单周报) 整个文件夹拖进窗口。
2. 选择本地技能文件夹或使用界面中的 GitHub 示例。保留项目范围，检查工具选项，点击“预览安装”。展开清单即可核对文件。选择全局会改动实际的用户技能目录。
3. 点击“确认安装”，查看右侧的共享关系。OpenCode 和 Codex 使用同一份文件，Claude Code 可以通过快捷链接访问。
4. 点击底部的“撤销”，或按 `⇧⌘H` 打开“操作记录”，选中本次安装并确认撤销。原始技能会保留。

从 GitHub 导入时，点击“添加技能”中的“GitHub 仓库”，可以直接填入示例地址，从列表选择 `web-design-guidelines`，再选择使用范围。详见[安装规则和验证记录](docs/install-and-undo.md)。

![原生添加技能、选择范围和确认安装](design/screens/native-install.png)

### 维护已安装的技能

- **检查更新**　按 `⇧⌘U` 打开“可用更新”，检查单个或全部 GitHub 来源。展开查看文件变化。检测到本地修改时可以保留原件，或为新版另取一个名称。
- **解除共享**　选中由 SkillShelf 管理的技能，在详情中点击“解除共享…”。确认后 OpenCode 和 Codex 继续使用原文件。点击“共享给 Claude…”即可重新添加链接。
- **移除和还原**　移除前核对受影响的工具，确认后保留备份。打开“操作记录”，点击“从备份还原…”。
- **恢复中断**　若启动时看到未完成操作，点击提示核对进度。可以恢复到操作前的状态，也可以先保留现状。遇到后续编辑时会暂停。

详见[更新、共享和恢复](docs/maintenance.md)。

### 隔离的安装测试

1. 点击左下角“安装测试”，再点击“安装示例技能”，观察右侧的虚线是否变为带绿色勾选的实线。
2. 点击共享关系右上角的信息按钮，可以在访达中检查安装后的 `SKILL.md`。
3. 点击“撤销安装”，状态恢复为“尚未安装”。若期间修改过示例，样机会保留文件并提示检查。

安装测试仅在系统临时目录内操作一个独立项目。验证结果说明三个文件入口指向同一个文件，未对真实 AI 客户端进行安装或加载测试。请勿在临时目录中保存个人资料。

![Mac 验证版完成共享核对后的原生窗口](design/screens/native-lab.png)

<details>
<summary>设计原型与开发历程</summary>

## 完整界面设计

![SkillShelf 浅色界面，展示技能列表、工具范围和共享关系](design/screens/library.png)

### 体验浏览器原型

在访达中双击 [design/index.html](design/index.html)，即可用浏览器体验。整个 `design` 文件夹可离线使用。数据均为示例，刷新后重置。原型不会扫描或修改真实技能。

1. 点击右上角“添加技能”，保留示例“选品助手”。在使用范围中选择“TikTok 运营”。
2. 点击“预览安装”，看看哪几个工具将共享同一份文件，再点击“确认安装”。
3. 在左侧切换“Panda”和“TikTok 运营”，比较两个项目能看到的技能。
4. 在“操作记录”中撤销刚才的安装，再到“我的技能”核对结果。

“需要关注”中可比较两个同名来源。在“设置”中切换深色外观，通过工具栏切换列表和网格。也可直接看 [深色网格](design/screens/dark-grid.png) 或 [安装预览](design/screens/install.png)。

## 第一版要解决的问题

用户把一个技能文件夹拖进窗口，选择项目和 AI 工具。安装前，用户能看清这次操作会影响谁。安装后，用户能验证共享关系，必要时撤销操作，保留原来的文件。

以一个同时使用 OpenCode、Codex 和 Claude Code 的项目为例，安装前的确认页可以这样说明实际影响。

> **将“选品助手”添加到“电商运营”项目**
>
> OpenCode 和 Codex 都能读取这个项目的共享目录。Claude Code 将通过快捷链接读取同一份文件。
>
> 这次会新增一份技能和一个链接。已有技能保持不变。你可以在操作记录中撤销安装。

遇到其他工具维护的同名技能，当前版本会暂停安装。可以去技能库查看原有来源，或另取一个安装名称。重新导入由 SkillShelf 安装且未被改动的技能时，确认页会显示文件变化，替换前会备份上一版。

## 开发顺序

| 阶段 | 可以亲手验收的结果 |
| --- | --- |
| M0 · 技术验证 | Mac 测试应用可以在隔离目录安装、验证和撤销一个示例技能 |
| M1 · 我的技能 | 在 Mac 上看清哪些工具共用文件，哪些存在同名冲突 |
| M2 · 安装与撤销 | 拖入本地文件夹或粘贴公开 GitHub 地址，全程无需打开终端 |
| M3 · 日常管理 | 检查更新、保护本地修改、解除共享、从中断中恢复 |
| M4 · Mac 1.0 | 在未配置开发环境的 Mac 上安装签名、公证后的应用并完成验收 |
| W1 · Windows 11 | 用 Windows 原生界面完成同一组操作 |

</details>

## 项目文档

- [产品需求](docs/product-requirements.md) 定义用户任务、功能范围、文件保护规则和试用目标。
- [Mac 界面规范](docs/mac-design.md) 说明布局、材质、控件、交互与原生实现要点。
- [开发计划](docs/development-plan.md) 包含首版范围、架构、工作量估算和首轮任务。
- [验收清单](docs/acceptance.md) 可以在每次演示时对照实际结果逐项检查。

预览版目前支持 Apple 芯片 Mac。独立干净 Mac、Windows 和三个真实 AI 客户端的加载行为仍待验证。

## 开源许可

SkillShelf 使用 [MIT 许可证](LICENSE)。内置的 Node.js、Vercel Skills 和其他依赖遵循各自的[第三方许可](THIRD_PARTY_NOTICES.md)。
