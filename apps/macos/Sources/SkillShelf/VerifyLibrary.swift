import AppKit

@MainActor
private func capturePanel(_ name: String) async throws {
    guard let output = ProcessInfo.processInfo.environment["SKILLSHELF_PREVIEWS"] else { return }
    try await Task.sleep(for: .milliseconds(550))
    guard
        let view = NSApp.windows.first(where: { $0.title == "SkillShelf" && $0.isVisible })?.attachedSheet?
            .contentView,
        let image = view.bitmapImageRepForCachingDisplay(in: view.bounds)
    else { throw LabFailure("未显示 \(name) 面板") }
    view.cacheDisplay(in: view.bounds, to: image)
    guard let data = image.representation(using: .png, properties: [:]) else { throw LabFailure("无法生成面板预览") }
    try data.write(to: URL(filePath: output).appending(path: name + ".png"), options: .atomic)
}

// Runs only in the relocated --verify-library bundle, with synthetic files and no saved projects.
@MainActor
func verifyLibrary(_ model: LibraryModel, home: URL, setGrid: (Bool) -> Void, inspect: (Skill?) -> Void) async {
    func check(_ condition: Bool, _ message: String) throws {
        if !condition { throw LabFailure(model.error ?? message) }
    }
    var failure: String?
    do {
        try check(model.filtered.count == 6, "全局扫描数量不符")
        let workspace = home.appending(path: "项目")
        let shop = workspace.appending(path: "电商运营")
        let code = workspace.appending(path: "体验项目")
        await model.addProject(shop)
        await model.addProject(shop.resolvingSymlinksInPath())
        try check(model.projects.count == 1, "同一目录被重复添加")
        try check(
            model.filtered.count == 7 && model.filtered.contains { $0.skillID == "product-research" }, "项目专用技能缺失")
        await model.addProject(code)
        try check(
            !model.filtered.contains { $0.skillID == "product-research" }
                && model.filtered.contains { $0.skillID == "agent-browser" }, "项目串联或全局继承错误")
        model.choose(.all)
        try check(model.filtered.count == 8, "技能总数不符")
        model.selectedID = model.filtered.first { $0.skillID == "agent-browser" }?.id
        try check(model.selected?.files.count == 1 && model.selected?.routes.count == 3, "共享关系错误")
        try await LabModel.captureIfRequested("library")
        setGrid(true)
        try await LabModel.captureIfRequested("grid")
        setGrid(false)
        model.choose(.attention)
        try check(model.filtered.count == 2, "失效链接或同名冲突未报告")
        model.search = "EGO-BROWSER"
        try check(model.filtered.count == 1 && model.selected?.status == .conflict, "冲突搜索错误")
        try check(model.selected?.routes.first { $0.tool == .open }?.source == 0, "目录优先级错误")
        try await LabModel.captureIfRequested("conflict")
        if ProcessInfo.processInfo.environment["SKILLSHELF_PREVIEWS"] != nil {
            inspect(model.selected)
            try await capturePanel("compare")
            inspect(nil)
        }
        model.search = "无匹配的名称"
        try check(model.filtered.isEmpty && model.selected == nil, "空结果保留了上次选择")
        model.choose(.tool(.claude))
        try check(model.filtered.count == 3, "Claude Code 筛选错误")
        model.choose(.tool(.codex))
        try check(
            !model.filtered.isEmpty && model.filtered.allSatisfy { $0.routes.contains { $0.tool == .codex } },
            "Codex 筛选错误")
        model.choose(.global)
        try check(model.filtered.allSatisfy { $0.project == nil }, "全局筛选错误")
        await model.forget(shop.path)
        try check(!model.library.items.contains { $0.skillID == "product-research" }, "移除项目视图后仍存在旧技能")
        try check(
            FileManager.default.fileExists(
                atPath: shop.appending(path: ".agents/skills/product-research/SKILL.md").path), "移除项目视图改动了磁盘")
        // Only the generated fixture home and its two test projects are writable here.
        let environment = ProcessInfo.processInfo.environment
        guard let temp = environment["TMPDIR"], temp == environment["HOME"],
            URL(filePath: temp).lastPathComponent.hasPrefix("SkillShelf 测试 "),
            home.standardizedFileURL.path == URL(filePath: temp).appending(path: "测试用户").standardizedFileURL.path
        else { throw LabFailure("测试主目录未隔离") }
        let installer = model.installer
        guard let interrupted = model.interrupted.first, interrupted.skill == "delivery-notes" else {
            throw LabFailure("启动时未读取中断记录 · \(model.notices.map(\.message))")
        }
        await installer.loadHistory()
        await installer.manage(interrupted, action: "recover", in: model)
        try check(installer.plan?.progress?.count ?? 0 >= 3, installer.error ?? "恢复预览缺少进度")
        try await capturePanel("recovery")
        installer.cancel()
        try check(model.interrupted.count == 1, "保留现状后记录丢失")
        await installer.manage(interrupted, action: "recover", in: model)
        await installer.confirm(in: model)
        try check(model.interrupted.isEmpty && installer.error == nil, installer.error ?? "未能恢复中断操作")
        let local = home.appending(path: "导入 示例")
        let skillID = "order-weekly-report"
        let template = "references/周报模板.md"
        let original = try Data(contentsOf: local.appending(path: "skills/订单周报/" + template))
        await installer.drop([home.appending(path: "敏感文件 示例/skills/private-notes")], in: model)
        try check(!installer.ready && installer.destination.isEmpty, "未选择范围时不能继续")
        installer.destination = "global"
        installer.pair = false
        await installer.preview()
        try check(
            installer.plan?.sensitive == [".env"] && !installer.canConfirm && installer.plan?.tools == [.claude],
            installer.error ?? "缺少隐藏凭据确认")
        try await capturePanel("sensitive")
        await installer.confirm(in: model)
        try check(
            !FileManager.default.fileExists(atPath: home.appending(path: ".claude/skills/private-notes").path),
            "未经确认复制了潜在凭据")
        installer.cancel()
        model.choose(.project(model.projects[0]))
        installer.start(in: model)
        try await capturePanel("add")
        await installer.drop([local], in: model)
        try check(installer.catalog?.choices.count == 2 && installer.name.isEmpty, installer.error ?? "应从两个技能中单选")
        installer.name = skillID
        try await capturePanel("choose")
        await installer.preview()
        try check(
            installer.plan?.tools.count == 3 && installer.plan?.count == 2, installer.error ?? "预览未识别三个工具和两个文件")
        try await capturePanel("preview")
        installer.cancel()
        let dest = code.appending(path: ".agents/skills/" + skillID)
        try check(!FileManager.default.fileExists(atPath: dest.path), "取消后目标目录存在")
        await installer.drop([local.appending(path: "skills/订单周报")], in: model)
        try check(installer.name == skillID, installer.error ?? "单个技能未被自动选中")
        await installer.preview()
        await installer.confirm(in: model)
        try check(
            installer.error == nil && model.selected?.skillID == skillID && model.selected?.files.count == 1
                && model.selected?.routes.count == 3, installer.error ?? "未定位已安装技能")
        try check(!model.filtered.contains { $0.skillID == "inventory-check" }, "安装了未选择的技能")
        try await LabModel.captureIfRequested("success")
        guard let selected = model.selected, let managed = model.managed(selected) else {
            throw LabFailure("未识别由 SkillShelf 管理的技能")
        }
        await installer.manage(managed, action: "unlink", in: model)
        try check(installer.plan?.maintenance == "unlink", installer.error ?? "未显示解除共享范围")
        try await capturePanel("unlink")
        await installer.confirm(in: model)
        guard let pair = installer.notice, pair.action == "unlink", model.selected?.routes.count == 2 else {
            throw LabFailure(installer.error ?? "解除共享后未保留两个工具")
        }
        await installer.manage(pair, action: "share", in: model)
        try await capturePanel("share")
        await installer.confirm(in: model)
        guard let shared = installer.notice, shared.action == "share", model.selected?.routes.count == 3 else {
            throw LabFailure(installer.error ?? "重新共享失败")
        }
        await installer.manage(shared, action: "remove", in: model)
        try check(installer.plan?.tools.count == 3, installer.error ?? "移除前未说明三个工具的影响")
        try await capturePanel("remove")
        installer.cancel()
        try check(FileManager.default.fileExists(atPath: dest.path), "取消移除后文件消失")
        await installer.manage(shared, action: "remove", in: model)
        await installer.confirm(in: model)
        guard let removed = installer.notice, removed.status == "removed",
            !FileManager.default.fileExists(atPath: dest.path)
        else { throw LabFailure(installer.error ?? "移除失败") }
        await installer.stop()
        await installer.loadHistory()
        try await capturePanel("removed-history")
        await installer.undoPreview(removed, in: model)
        try await capturePanel("restore")
        await installer.confirm(in: model)
        let templateAfterRestore = try Data(contentsOf: dest.appending(path: template))
        try check(
            templateAfterRestore == original && model.selected?.routes.count == 3, installer.error ?? "备份还原失败")
        for action in [shared, pair] {
            await installer.undoPreview(action, in: model)
            await installer.confirm(in: model)
        }
        try check(model.selected?.routes.count == 3 && installer.error == nil, installer.error ?? "撤销共享变更失败")
        await installer.drop([home.appending(path: "新版 示例/skills/" + skillID)], in: model)
        await installer.preview()
        try check(
            installer.plan?.replacing == true && installer.plan?.changes?.modified == ["SKILL.md"]
                && installer.plan?.changes?.added == ["notes.txt"]
                && installer.plan?.changes?.removed == [template],
            installer.error ?? "替换差异未显示")
        try await capturePanel("replace")
        await installer.confirm(in: model)
        guard let replacement = installer.notice, replacement.replacing else {
            throw LabFailure(installer.error ?? "替换未完成")
        }
        let updated = try String(contentsOf: dest.appending(path: "notes.txt"), encoding: .utf8)
        try check(updated == "新版文件", "未安装新版配套文件")
        await installer.undoPreview(replacement, in: model)
        await installer.confirm(in: model)
        let restored = try Data(contentsOf: dest.appending(path: template))
        try check(restored == original, installer.error ?? "上一版配套文件未恢复")
        await installer.stop()
        await installer.loadHistory()
        guard let op = installer.records.first(where: { $0.status == "installed" }),
            installer.records.first?.status == "undone"
        else {
            throw LabFailure(installer.error ?? "重启后没有找到操作记录")
        }
        try await capturePanel("history")
        await installer.undoPreview(op, in: model)
        try await capturePanel("undo")
        await installer.confirm(in: model)
        try check(
            !FileManager.default.fileExists(atPath: dest.path)
                && !model.filtered.contains { $0.skillID == skillID }, installer.error ?? "未还原项目")
        if ProcessInfo.processInfo.environment["SKILLSHELF_LIVE_TEST"] == "1" {
            installer.showUpdates(in: model)
            guard let prior = installer.remotes.first, prior.skill == "web-design-guidelines" else {
                throw LabFailure("未识别用于比对的旧版样例")
            }
            await installer.check(installer.remotes, in: model)
            guard let newVersion = installer.checks.first(where: { $0.operation == prior.id }),
                newVersion.available, !newVersion.edited
            else { throw LabFailure(installer.checkErrors[prior.id] ?? "未发现远程差异") }
            guard let edited = installer.checks.first(where: { $0.edited }),
                edited.localChanges.modified == ["SKILL.md"]
            else { throw LabFailure("未识别已编辑的技能 · \(installer.checkErrors)") }
            installer.copyName[edited.operation] = "design-reference"
            try await capturePanel("updates")
            await installer.previewUpdate(newVersion, in: model, copy: false)
            try check(
                installer.plan?.action == "update" && installer.plan?.comparison != nil,
                installer.error ?? "未显示新版对照")
            try await capturePanel("update-review")
            await installer.confirm(in: model)
            guard let updated = installer.notice, updated.action == "update" else {
                throw LabFailure(installer.error ?? "更新失败")
            }
            installer.showUpdates(in: model, for: updated)
            await installer.check([updated], in: model)
            try check(
                installer.checks.first { $0.operation == updated.id }?.available == false,
                installer.checkErrors[updated.id] ?? "最新版本被重复提示更新")
            installer.cancel()
            for version in [updated, prior] {
                await installer.undoPreview(version, in: model)
                await installer.confirm(in: model)
            }
            try check(installer.error == nil, installer.error ?? "撤销更新失败")
            installer.showUpdates(in: model)
            installer.copyName[edited.operation] = "design-reference"
            await installer.previewUpdate(edited, in: model, copy: true)
            try check(
                installer.plan?.replacing == false && installer.plan?.skill == "design-reference"
                    && installer.plan?.comparison?.local.contains("手动编辑") == true, installer.error ?? "另存副本未保留本地说明"
            )
            try await capturePanel("save-copy")
            await installer.confirm(in: model)
            guard let copy = installer.notice, model.selected?.skillID == "design-reference" else {
                throw LabFailure(installer.error ?? "独立副本安装失败")
            }
            await installer.undoPreview(copy, in: model)
            await installer.confirm(in: model)
            try check(!model.filtered.contains { $0.skillID == "design-reference" }, installer.error ?? "独立副本未撤销")
            model.choose(.project(model.projects[0]))
            installer.start(in: model)
            installer.kind = "github"
            installer.github = "https://github.com/vercel-labs/agent-skills"
            try await capturePanel("github")
            await installer.resolve()
            try check((installer.catalog?.choices.count ?? 0) > 1, installer.error ?? "GitHub 仓库缺少多个技能")
            installer.name = "web-design-guidelines"
            await installer.preview()
            try check(
                installer.plan?.kind == "github" && installer.plan?.source == "vercel-labs/agent-skills"
                    && installer.plan?.files.contains("SKILL.md") == true,
                installer.error ?? "未显示 GitHub 文件")
            try await capturePanel("github-review")
            await installer.confirm(in: model)
            guard let installed = installer.notice, model.selected?.skillID == "web-design-guidelines" else {
                throw LabFailure(installer.error ?? "GitHub 导入未成功")
            }
            let lockURL = code.appending(path: "skills-lock.json")
            let lock = try JSONSerialization.jsonObject(with: Data(contentsOf: lockURL)) as? [String: Any]
            let entry = (lock?["skills"] as? [String: [String: Any]])?[installed.skill]
            try check(
                entry?["source"] as? String == "vercel-labs/agent-skills"
                    && entry?["sourceType"] as? String == "github", "仓库来源未正确保留")
            await installer.undoPreview(installed, in: model)
            await installer.confirm(in: model)
            try check(
                !model.filtered.contains { $0.skillID == "web-design-guidelines" },
                installer.error ?? "GitHub 撤销未还原")
        }
    } catch { failure = error.localizedDescription }
    await model.stop()
    let text =
        failure.map { "FAIL \($0)" }
        ?? "PASS native library · global, projects, search, sharing, conflict, local import, cancel, sensitive files, replacement, history, undo, unlink, share, removal, restore and interrupted recovery"
        + (ProcessInfo.processInfo.environment["SKILLSHELF_LIVE_TEST"] == "1"
            ? " · GitHub check + update + save copy + import + undo" : "")
    FileHandle.standardOutput.write(Data((text + "\n").utf8))
    exit(failure == nil ? 0 : 1)
}
