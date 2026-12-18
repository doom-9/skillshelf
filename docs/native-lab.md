# Mac 0.1.0 本地验证记录

[项目首页](../README.md) · [任务计划](development-plan.md) · [验收清单](acceptance.md)

## 验证对象

在 Apple 芯片、macOS 27.3 和 Xcode 27.3 下构建，使用 Swift 6.4.4、Node.js 24.23.0、pnpm 12.29.0、TypeScript 5.9.3 和 `skills` 1.11.0。应用包约 125 MB，包含 Node.js、运行依赖和许可文件。当前使用本机临时签名，尚未申请 Developer ID 签名或公证。

应用启动时通过标准输入输出与内置引擎通信。仅接受固定的示例技能与测试项目，接口中没有自定义安装路径。预览阶段创建一次性凭证，确认后重新核对目录。正常关闭应用后，子进程收到管道关闭信号并退出。

## 文件变化

测试目录位于系统临时目录下的 `SkillShelf-M0-v1`，由标记文件识别。同一用户再次打开可继续上一次的验证，系统清理临时目录后会重新初始化。`Home` 是替代的用户目录，SDK 的统计功能关闭。应用内不扫描用户真实的 AI 工具目录。

| 位置 | 安装后 | 撤销后 |
| --- | --- | --- |
| `导入来源/product-research/SKILL.md` | 原始示例保留 | 保留 |
| `电商运营 示例/.agents/skills/product-research/SKILL.md` | OpenCode 和 Codex 共享一份文件 | 移除本次新增的文件和空目录 |
| `电商运营 示例/.claude/skills/product-research` | 指向 `../../.agents/skills/product-research` 的目录符号链接 | 解除链接 |
| `电商运营 示例/skills-lock.json` | 一个本地来源的 v2 锁条目 | 核对内容后移除 |
| `电商运营 示例/.gitignore` | 原内容保留 | 原内容保留 |

独立调用 `removeSkills` 后，SDK 留下空的工具目录和锁文件。样机采用逐项撤销，先检查原文件、目标文件、链接、锁文件与目录内容，再移除本次创建且未变化的条目。额外文件、链接被替换或内容变化都会阻止自动清理。手动恢复原内容后可点右上角重新检查。此方案针对固定示例，通用项目的备份、合并与恢复仍需在 M2、M3 实现。

## 结果和限制

| 检查 | 结果 |
| --- | --- |
| 五组引擎测试 | 通过。覆盖两轮安装和撤销、共享编辑、过期预览、同名目录、重定向、修改锁文件、重启、模拟中断和额外文档保护 |
| 原生应用自动验证 | 将应用包复制到含中文和空格的独立路径，隔离主目录并清空 `PATH`。启动 SwiftUI 窗口，通过与按钮共用的操作方法完成两轮安装与撤销，核实三个入口的实际文件路径 |
| 打包 | 本地签名完整性检查通过。运行时没有指向开发项目或包管理器缓存的链接。原生程序和 Node.js 直接动态依赖均为系统库 |
| 公开仓库探测 | 在空 `PATH` 下独立调用 `resolveSource('vercel-labs/agent-skills')` 成功列出 9 个技能。指定 `ref: 'main'` 时调用 Git 并报告 `spawn git ENOENT`。未对外部技能执行安装或脚本 |
| 未验证 | 独立干净 Mac、macOS 26 实机、Windows 11、真实 AI 客户端加载与手动点击体验。发布前需要补齐相应验收 |

## 复现命令

在仓库根目录使用 `.node-version` 指定的官方 Node.js 发行包、项目指定版本的 pnpm 和包含 macOS 26 或更新 SDK 的 Xcode。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
pnpm test
pnpm build:mac
pnpm verify:mac
```

`pnpm verify:mac --capture` 会额外将本次自测窗口的两个状态保存到 `build/previews/`。常规启动不采集窗口。`build/SkillShelf.app` 是生成物，重建时替换，请勿直接在包内编辑。

Windows 可使用前三条命令运行同一组引擎测试。仓库已准备手动触发的双平台工作流，尚未上传或执行。若 Windows 无法创建链接或生成独立副本，测试应报告实际失败，界面不得将其标成共享。
