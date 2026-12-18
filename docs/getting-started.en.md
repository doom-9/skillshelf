# Getting started with SkillShelf on Mac

[Home](../README.en.md) · [简体中文](getting-started.md) · [All releases](https://github.com/doom-9/skillshelf/releases) · [Report an issue](https://github.com/doom-9/skillshelf/issues)

## Install and open SkillShelf

This preview requires a Mac with Apple silicon and macOS 26 or later. Check **Apple menu → About This Mac** for your chip and macOS version. The app’s interface is in Simplified Chinese. The instructions below include the labels you’ll see on screen.

1. Use **Download for Mac** on the [English home page](../README.en.md). If you’re on the Releases page, choose `SkillShelf-macOS-arm64.dmg` under **Assets**. The `.sha256` file contains the checksum.
2. Open the DMG, drag **SkillShelf** to **Applications**, then eject the disk image when the copy finishes.
3. Open SkillShelf from **Applications**. **我的技能** (My Skills) lists skills already on your Mac.

### If macOS blocks the first launch

This preview uses an ad hoc signature. It has no Developer ID signature or Apple notarization. Only proceed if you trust the project and have verified that the file came from [doom-9/skillshelf](https://github.com/doom-9/skillshelf/releases).

If macOS says it can’t verify the developer, check **System Settings → Privacy & Security** after trying to open the app. If **Open Anyway** appears for **SkillShelf**, you can allow this app individually. Keep system security protections enabled. If macOS reports malware or damage, or if the checksum differs, stop and discard the download. See [Apple’s guide to opening apps safely](https://support.apple.com/en-us/102445).

## Find and install a skill

The search box only searches your local library. To discover new skills, visit [skills.sh](https://www.skills.sh/) and follow the GitHub link on a skill’s page. For example, on [web-design-guidelines](https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines), click `vercel-labs/agent-skills` to open the repository. Check the author and read the skill’s instructions before installing.

1. Click **添加技能** (Add Skill) or press `⌘N`. Choose **GitHub 仓库** (GitHub Repository), paste the repository’s main URL, such as `https://github.com/vercel-labs/agent-skills`, and click **读取仓库** (Load Repository). Skill page URLs and install commands won’t work here. For a folder on your Mac, choose **本地文件夹** (Local Folder) instead.
2. Pick one skill, such as `web-design-guidelines`. Under **使用范围** (Scope), select a project, click **选择其他项目…** (Choose Another Project), or choose **全局 · 所有项目** (All Projects).
3. Select the tools. OpenCode and Codex share one directory, so they appear as a pair. If you select only Claude Code, OpenCode may still read that directory.
4. Click **预览安装** (Preview Installation). Review the files, project, and tools before clicking **确认安装** (Confirm Installation). If you see **确认替换** (Confirm Replacement), check which existing skill would change before proceeding.

## Update or undo a change

| In the sidebar | What to do |
| --- | --- |
| **可用更新** (Available Updates) | Click **检查全部** (Check All) to check skills installed from GitHub. Review the changes before updating. You can save a separate copy to keep local edits. |
| **操作记录** (History) | Find the latest change for the skill. Select **撤销…** (Undo) or **从备份还原…** (Restore from Backup) and review the affected files. |

Browsing, installing local folders, and undoing changes work offline. SkillShelf contacts GitHub when you import a repository or check and preview updates. You can find history and backups in `~/Library/Application Support/SkillShelf/`. The app shows which files each tool can access. Actual loading depends on the tool’s configuration.

## Update or remove SkillShelf

To update the app, finish any pending operations, quit SkillShelf, and replace it with the new copy from [Releases](https://github.com/doom-9/skillshelf/releases). **可用更新** checks for skill updates only.

Moving the app to the Trash leaves installed skills, projects, history, and backups in place. If you also want to remove managed skills, review and remove them in the app first.
