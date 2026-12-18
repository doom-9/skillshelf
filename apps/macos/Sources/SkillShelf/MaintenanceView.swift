import SwiftUI

extension Review {
    var maintenanceTitle: String {
        switch maintenance {
        case "share": "共享给 Claude Code"
        case "unlink": "解除 Claude Code 共享"
        case "remove": "移除技能"
        case "restore": "从备份还原"
        default: "恢复未完成的操作"
        }
    }
    var confirmation: String {
        switch maintenance {
        case "share": "确认共享"
        case "unlink": "确认解除"
        case "remove": "确认移除"
        case "restore": "确认还原"
        default: "确认恢复"
        }
    }
}

struct MaintenanceReview: View {
    let plan: Review
    private var summary: String {
        switch plan.maintenance {
        case "share": "将添加一个快捷链接。三个工具读取同一份技能文件，后续修改会一起生效。"
        case "unlink": "只移除 Claude Code 的快捷链接。OpenCode 和 Codex 继续使用原文件，原始导入文件夹保持不变。"
        case "remove": "将备份并移除这份技能和对应的来源记录。原始导入文件夹会保留，可从操作记录还原。"
        case "restore": "还原备份文件和对应的来源记录，保留其他技能。如果已有同名文件，操作会暂停。"
        default: "恢复到这次操作开始前的状态。选择保留现状会关闭窗口，稍后仍可以从操作记录继续。"
        }
    }
    private func impact(_ tool: Agent) -> String {
        switch plan.maintenance {
        case "unlink": tool == .claude ? "移除本次链接" : "保留原文件"
        case "share": tool == .claude ? "添加共享链接" : "保留原文件"
        case "remove": tool == .claude && plan.link != nil ? "解除链接" : "移除文件入口"
        case "restore": "还原文件入口"
        default: "恢复操作前状态"
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(plan.skill).font(.title3.bold()).textSelection(.enabled)
            Text(plan.project.map { "项目 · " + URL(filePath: $0).lastPathComponent } ?? "全局 · 所有项目")
                .font(.callout).foregroundStyle(.secondary).lineLimit(2).truncationMode(.middle).help(
                    plan.project ?? "所有项目")
        }.frame(maxWidth: .infinity, alignment: .leading).padding(15).background(
            .blue.opacity(0.08), in: .rect(cornerRadius: 16))
        Text(summary).fixedSize(horizontal: false, vertical: true)
        if let progress = plan.progress {
            Text("已核对的进度").font(.headline)
            ForEach(progress, id: \.self) { line in Label(line, systemImage: "checkmark.circle").font(.callout) }
        } else {
            Text("受影响的工具").font(.headline)
            ForEach(plan.tools, id: \.self) { tool in
                HStack(spacing: 10) {
                    AgentMark(agent: tool, size: 28)
                    Text(tool.rawValue).fontWeight(.medium)
                    Spacer()
                    Text(impact(tool)).foregroundStyle(.secondary)
                }
            }
            if ["remove", "restore"].contains(plan.maintenance ?? "") {
                Label(
                    "\(plan.count) 个文件 · \(ByteCountFormatter.string(fromByteCount:Int64(plan.bytes),countStyle:.file))",
                    systemImage: "doc.on.doc")
            }
        }
        ForEach(plan.warnings, id: \.self) { text in
            Label(text, systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
        }
        Divider()
        DisclosureGroup("查看受影响的位置与文件") {
            VStack(alignment: .leading, spacing: 8) {
                Text(plan.folder)
                if let link = plan.link { Text(link) }
                if plan.maintenance != "share" && plan.maintenance != "unlink" {
                    Text(plan.lock)
                    ForEach(plan.files, id: \.self) { file in Text(file) }
                }
            }.font(.caption.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
        }
        if plan.maintenance == "unlink" {
            Text("Claude Code 的其他来源不受影响。解除后可在技能详情中重新共享。")
                .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct VersionComparison: View {
    let text: Review.Comparison
    private func document(_ title: String, _ body: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.headline)
            ScrollView {
                Text(verbatim: body).font(.caption.monospaced()).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading).padding(10)
            }.frame(height: 245).background(.background, in: .rect(cornerRadius: 10))
        }.frame(maxWidth: .infinity)
    }
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            document("本地", text.local)
            document("新版", text.remote)
        }.padding(.vertical, 8)
        Text("每份说明最多显示前 24,000 个字符。文件差异按完整内容计算。").font(.caption).foregroundStyle(.secondary)
    }
}

struct UpdateList: View {
    @Bindable var install: InstallModel
    let library: LibraryModel
    var body: some View {
        Text("检查和预览更新时会访问 GitHub。按技能文件的实际变化判断更新，本地文件夹来源不会联网。")
            .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        if install.remotes.isEmpty {
            ContentUnavailableView(
                "暂无可检查的 GitHub 技能", systemImage: "arrow.down.circle",
                description: Text("从公开 GitHub 仓库添加技能后，可以在这里比较新版。")
            ).padding(.top, 70)
        } else {
            let ordered =
                install.remotes.filter { $0.id == install.focusUpdate }
                + install.remotes.filter { $0.id != install.focusUpdate }
            ForEach(ordered) { item in
                VStack(alignment: .leading, spacing: 7) {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.skill).font(.headline).textSelection(.enabled)
                            Text(
                                item.source + " · "
                                    + (item.project.map { URL(filePath: $0).lastPathComponent } ?? "全局")
                            ).foregroundStyle(.secondary).font(.callout).help(item.project ?? "全局")
                        }
                        Spacer()
                        Button("检查更新") { Task { await install.check([item], in: library) } }.buttonStyle(.glass)
                    }
                    if let message = install.checkErrors[item.id] {
                        Label(message, systemImage: "exclamationmark.triangle").foregroundStyle(.orange).font(
                            .callout)
                    }
                    if let check = install.checks.first(where: { $0.operation == item.id }) {
                        result(item, check)
                    } else {
                        Text("尚未检查").font(.callout).foregroundStyle(.secondary)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(13).background(
                    .background.opacity(0.8), in: .rect(cornerRadius: 16))
            }
        }
    }
    @ViewBuilder private func result(_ item: Receipt, _ check: UpdateCheck) -> some View {
        let stale = check.stale == true || install.checkErrors[item.id] != nil
        HStack {
            Text(stale ? "上次结果已过期" : check.available ? "有新版本" : "来源版本未变化")
                .fontWeight(.medium).foregroundStyle(
                    stale ? Color.orange : check.available ? Color.blue : Color.secondary)
            Spacer()
            Text("上次成功 · " + Receipt.format(check.checked)).font(.caption).foregroundStyle(.secondary)
        }
        if let commit = check.commit {
            let before = item.commit.map { String($0.prefix(8)) + " → " } ?? ""
            Text("Git · \(before)\(commit.prefix(8))")
                .font(.caption.monospaced()).foregroundStyle(.secondary).help(commit)
        }
        if check.available { delta("远程变化", check.changes) }
        if check.edited {
            Label("发现本地修改。原件会保留，可以给新版另取名称。", systemImage: "exclamationmark.shield.fill")
                .foregroundStyle(.orange).font(.callout).fixedSize(horizontal: false, vertical: true)
            delta("本地修改", check.localChanges)
        }
        if !stale && (check.available || check.edited) {
            if check.edited {
                HStack {
                    TextField(
                        "新版的安装名称",
                        text: Binding(
                            get: { install.copyName[item.id] ?? "" }, set: { install.copyName[item.id] = $0 })
                    ).textFieldStyle(.roundedBorder)
                    Button("保留本地版本") { install.cancel() }
                    Button("预览另存…") { Task { await install.previewUpdate(check, in: library, copy: true) } }
                        .disabled((install.copyName[item.id] ?? "").isEmpty)
                }
            } else {
                Button("比较并预览更新…") { Task { await install.previewUpdate(check, in: library, copy: false) } }
                    .buttonStyle(.glassProminent)
            }
        }
    }
    private func delta(_ title: String, _ change: Review.Changes) -> some View {
        DisclosureGroup(
            "\(title) · 新增 \(change.added.count)　修改 \(change.modified.count)　移除 \(change.removed.count)"
        ) {
            VStack(alignment: .leading, spacing: 4) {
                ForEach(change.added, id: \.self) { file in Text("新增 · " + file) }
                ForEach(change.modified, id: \.self) { file in Text("修改 · " + file) }
                ForEach(change.removed, id: \.self) { file in Text("移除 · " + file) }
            }.font(.caption.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
        }.font(.callout)
    }
}
