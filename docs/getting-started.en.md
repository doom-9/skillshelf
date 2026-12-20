# Getting started with SkillShelf on Mac

[Home](../README.en.md) · [简体中文](getting-started.md) · [All releases](https://github.com/doom-9/skillshelf/releases) · [Report an issue](https://github.com/doom-9/skillshelf/issues)

## Install and open SkillShelf

This preview requires a Mac with Apple silicon and macOS 26 or later. Check **Apple menu → About This Mac** for your chip and macOS version. Versions through 0.7 have a Chinese interface. Starting with 0.8, press `⌘,` and choose **English** under **通用** (General).

1. Use **Download for Mac** on the [English home page](../README.en.md). If you’re on the Releases page, choose `SkillShelf-macOS-arm64.dmg` under **Assets**. The `.sha256` file contains the checksum.
2. Open the DMG, drag **SkillShelf** to **Applications**, then eject the disk image when the copy finishes.
3. Open SkillShelf from **Applications**. **我的技能** (My Skills) lists skills already on your Mac.

### If macOS blocks the first launch

This preview uses an ad hoc signature. It has no Developer ID signature or Apple notarization. Only proceed if you trust the project and have verified that the file came from [doom-9/skillshelf](https://github.com/doom-9/skillshelf/releases).

If macOS says it can’t verify the developer, check **System Settings → Privacy & Security** after trying to open the app. If **Open Anyway** appears for **SkillShelf**, you can allow this app individually. Keep system security protections enabled. If macOS reports malware or damage, or if the checksum differs, stop and discard the download. See [Apple’s guide to opening apps safely](https://support.apple.com/en-us/102445).

## Find and install a skill

### Search inside SkillShelf (0.6 and later)

1. Open **发现技能** (Discover) in the sidebar. Enter a keyword such as `pdf` and press Return. SkillShelf sends your search terms to [skills.sh](https://www.skills.sh/). Keep private information out of searches. The search box in **我的技能** still searches your Mac only.
2. Compare repository names, especially when several skills have the same name. Click **查看详情** (Details) to load the description, file count, and instructions from the selected GitHub repository. Check the source and read the instructions before installing.
3. Click **选择安装范围…** (Choose scope…), select a project or all projects, then select your tools. Click **预览安装** (Preview Install) and review the changes. You can cancel and return to the search results.
4. Click **确认安装** (Confirm Install). The app returns to your library. For skills marked **已安装** (Installed), choose a different project or name, or go to **可用更新** (Skill Updates) to update the existing installation.

### Browse and save skills (0.7 and later)

- **分类浏览** (Categories) offers 12 starting points. Eight come from [skills.sh Topics](https://www.skills.sh/topic). SkillShelf combines related searches for office documents, e-commerce, data analysis, and media creation.
- **热门榜** (Popular) shows all-time installs. **趋势榜** (Trending) shows installs over the last 24 hours. Each list shows up to 50 GitHub entries. Ranks may skip numbers because SkillShelf preserves the directory’s original positions when it skips unsupported sources. Use the refresh button for new data. Always check the source regardless of rank.
- **我的收藏** (Favorites) lists the skills you starred. Click the star in a list or on a detail page to save or remove a favorite. Removing a favorite leaves the installation untouched.
- **最近浏览** (Recent) keeps the last 30 distinct skills whose details loaded successfully. Switch off **记录浏览** (Record visits) to pause recording. Click the × on a row to forget one visit, or choose **清空记录…** (Clear history…) and confirm. Favorites and installation history stay intact.

Only the repository, skill name, and date are saved locally for each entry. You can browse favorites and recent visits offline. Opening a detail page checks the GitHub source again and requires a connection.

### Import from a browser or a folder (including 0.5)

If the sidebar has no Discover entry, visit [skills.sh](https://www.skills.sh/) and follow the GitHub link on a skill’s page. For example, on [web-design-guidelines](https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines), click `vercel-labs/agent-skills` to open the repository. Check the author and read the skill’s instructions before installing.

1. Click **添加技能** (Add Skill) or press `⌘N`. Choose **GitHub 仓库** (GitHub Repository), paste the repository’s main URL, such as `https://github.com/vercel-labs/agent-skills`, and click **读取仓库** (Load Repository). Skill page URLs and install commands won’t work here. For a folder on your Mac, choose **本地文件夹** (Local Folder) instead.
2. Pick one skill, such as `web-design-guidelines`. Under **使用范围** (Scope), select a project, click **选择其他项目…** (Other project…), or choose **全局 · 所有项目** (Global · All projects).
3. Select the tools. OpenCode and Codex share one directory, so they appear as a pair. If you select only Claude Code, OpenCode may still read that directory.
4. Click **预览安装** (Preview Install). Review the files, project, and tools before clicking **确认安装** (Confirm Install). If you see **确认替换** (Confirm Replacement), check which existing skill would change before proceeding.

## Update or undo a change

| In the sidebar | What to do |
| --- | --- |
| **可用更新** (Skill Updates) | Click **检查全部** (Check All) to check skills installed from GitHub. Review the changes before updating. You can save a separate copy to keep local edits. |
| **操作记录** (History) | Find the latest change for the skill. Select **撤销…** (Undo…) or **从备份还原…** (Restore backup…) and review the affected files. |

Browsing, installing local folders, and undoing changes work offline. SkillShelf contacts GitHub when you import a repository or check and preview updates. You can find history and backups in `~/Library/Application Support/SkillShelf/`. The app shows which files each tool can access. Actual loading depends on the tool’s configuration.

## Review conflicts and interrupted changes (0.9 and later)

Press `⌘3` to open **Needs Review**. The sidebar count includes skills, unchecked locations, and unfinished operations. The filters count skills only.

1. Choose **Conflict** or **Separate copies**. Select a skill and press Return to see which source each tool is expected to use. Codex may list more than one skill with the same name. Check the source numbers and full paths.
2. Choose **Compare SKILL.md** to see both files with the first difference highlighted. Switch sources on either side if there are more than two. Long files show an excerpt. Scripts and supporting files can differ even when the instructions match.
3. To use a separate copy, choose **Save a copy…**, enter a new name, select a scope and tools, then review and confirm. The original files and links stay in place, so the original conflict will still appear. You can undo the copy in **History**.
4. For broken links, select **Review**, check the entry and target in Finder, then press `⌘R` after fixing them. For an interrupted operation, choose **Review recovery…** and inspect the proposed changes. Choose **Keep as is** to return to this later in **History**.

Press `⌘1` for My Skills, `⌘2` for Discover, or `⌘/` for the shortcut guide. **Try install & undo** uses a temporary project.

## Settings (0.8 and later)

Click **设置** (Settings) in the lower left or press `⌘,`. Changes are saved on this Mac.

- **General** lets you switch between Simplified Chinese, English, and the system language. System mode uses Simplified Chinese for Chinese locales and English otherwise. Choose System, Light, or Dark for appearance. Project names, file paths, and skill content stay in their original language.
- **Installation** lets you choose default tools and scope. SkillShelf asks for a scope by default. You can preselect a workspace or all projects. Adding from a project always prioritizes that project. Removing the default workspace restores the prompt. Each install still requires a review and confirmation.
- **Storage & Backups** shows backup and database sizes. Open History to undo or restore a change. Cleanup permanently deletes only verified copies left by undone or failed operations, after confirmation. Protected and unverified copies stay in place.
- **App Updates** checks GitHub Releases for a newer Mac installer on request. Preview builds include previews. Stable builds check stable releases only. The check sends no project data and never installs automatically. If GitHub limits requests, retry later.

## Update or remove SkillShelf

To update the app, finish any pending operations, quit SkillShelf, and replace it with the new copy from [Releases](https://github.com/doom-9/skillshelf/releases). **可用更新** checks for skill updates only.

Moving the app to the Trash leaves installed skills, projects, history, and backups in place. If you also want to remove managed skills, review and remove them in the app first.
