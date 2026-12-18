import AppKit
import SwiftUI

struct InstallSheet: View {
    @Bindable var install: InstallModel
    let library: LibraryModel
    @State private var filesVisible = false
    @State private var targeted = false

    private var title: String {
        switch install.step {
        case .source: "添加技能"
        case .select: "选择技能和使用范围"
        case .preview: install.plan?.replacing == true ? "确认替换" : "确认安装"
        case .undo: maintenanceReview?.maintenanceTitle ?? (install.plan?.replacing == true ? "恢复上一版" : "撤销安装")
        case .updates: "可用更新"
        case .update: install.plan?.replacing == true ? "确认更新" : "另存新版"
        case .maintenance: install.plan?.maintenanceTitle ?? "确认变更"
        case .history: "操作记录"
        }
    }

    private var maintenanceReview: Review? {
        guard let plan = install.plan, plan.maintenance != nil else { return nil }
        return plan
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                SkillTile(
                    symbol: install.step == .history
                        ? "clock.arrow.circlepath"
                        : install.step == .undo
                            ? "arrow.uturn.backward"
                            : install.step == .maintenance ? "checkmark.shield" : "tray.and.arrow.down.fill",
                    color: .blue, size: 38)
                Text(title).font(.title2.bold())
                Spacer()
                if install.step == .history {
                    Button {
                        Task { await install.loadHistory() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .buttonStyle(.glass).help("刷新操作记录").disabled(install.busy != nil)
                } else if [.source, .select, .preview].contains(install.step) {
                    Text(install.step == .source ? "1 / 3" : install.step == .select ? "2 / 3" : "3 / 3")
                        .font(.callout.monospacedDigit()).foregroundStyle(.secondary)
                }
            }
            ScrollView {
                VStack(alignment: .leading, spacing: install.step == .select ? 11 : 15) {
                    switch install.step {
                    case .source: source
                    case .select: selection
                    case .updates: UpdateList(install: install, library: library)
                    case .preview, .undo, .maintenance, .update:
                        if let plan = install.plan {
                            if plan.maintenance != nil { MaintenanceReview(plan: plan) } else { review(plan) }
                        }
                    case .history: history
                    }
                }.padding(3).frame(maxWidth: .infinity, alignment: .leading)
            }.disabled(install.busy != nil).id(install.step)
            if let busy = install.busy {
                HStack {
                    ProgressView().controlSize(.small)
                    Text(busy).foregroundStyle(.secondary)
                }
            }
            if let error = install.error {
                Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange).fixedSize(
                    horizontal: false, vertical: true)
            }
            Divider()
            footer.controlSize(.large)
        }
        .padding(24).frame(
            width: [.history, .updates, .update].contains(install.step) ? 625 : 548,
            height: install.step == .source ? 455 : 610
        )
        .interactiveDismissDisabled()
        .onChange(of: install.step) { _, _ in filesVisible = false }
    }

    private var source: some View {
        VStack(alignment: .leading, spacing: 18) {
            Picker("技能来源", selection: $install.kind) {
                Text("本地文件夹").tag("local")
                Text("GitHub 仓库").tag("github")
            }.labelsHidden().pickerStyle(.segmented).controlSize(.large).fixedSize(
                horizontal: false, vertical: true
            ).onChange(of: install.kind) { _, _ in install.error = nil }
            if install.kind == "local" {
                Button {
                    Task { await install.pick(target: false) }
                } label: {
                    VStack(spacing: 10) {
                        Image(systemName: "folder.fill").font(.system(size: 46)).foregroundStyle(.blue.gradient)
                        Text("拖入技能文件夹，或点击选择").font(.headline)
                        Text(install.folder.isEmpty ? "支持单个技能或包含多个技能的文件夹" : install.folder)
                            .font(.callout).foregroundStyle(.secondary).lineLimit(2).truncationMode(.middle)
                    }.frame(maxWidth: .infinity, minHeight: 150)
                        .background(.blue.opacity(targeted ? 0.14 : 0.055), in: .rect(cornerRadius: 18))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18).stroke(
                                .blue.opacity(0.5), style: .init(lineWidth: 1.3, dash: [6, 5]))
                        )
                        .contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .dropDestination(for: URL.self, isEnabled: install.busy == nil) { urls, _ in
                        Task { await install.drop(urls, in: library) }
                    }
                    .onDropSessionUpdated { session in targeted = session.phase == .active }
                Text("读取文件夹中的 SKILL.md。原文件保留在原处，安装完成后是一份独立副本。")
                    .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            } else {
                Text("公开仓库地址").font(.headline)
                TextField("https://github.com/作者/仓库", text: $install.github).textFieldStyle(.roundedBorder)
                    .controlSize(.large)
                Button("填入示例 · vercel-labs/agent-skills") {
                    install.github = "https://github.com/vercel-labs/agent-skills"
                }.buttonStyle(.link)
                Text("读取时会从 GitHub 下载默认分支的快照。下一步选择其中一项，安装前可查看文件清单。仅支持公开仓库首页。")
                    .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder private var selection: some View {
        if let catalog = install.catalog {
            HStack {
                Image(systemName: catalog.kind == "github" ? "arrow.triangle.branch" : "folder")
                Text(
                    catalog.kind == "github" ? catalog.location : URL(filePath: catalog.location).lastPathComponent
                )
                .lineLimit(1).truncationMode(.middle).help(catalog.location)
                Spacer()
                if catalog.choices.count > 1 && !install.name.isEmpty {
                    Text("已选 · " + install.name).foregroundStyle(.blue).lineLimit(1).truncationMode(.middle)
                }
                Text("\(catalog.choices.count) 项")
            }.font(.callout).foregroundStyle(.secondary)
            if catalog.choices.count > 1 {
                ScrollView {
                    LazyVStack(spacing: 4) {
                        ForEach(catalog.choices) { choice in
                            let active = install.name == choice.name
                            Button {
                                if !active {
                                    install.name = choice.name
                                    install.rename = ""
                                    install.error = nil
                                }
                            } label: {
                                HStack(alignment: .top, spacing: 10) {
                                    Image(systemName: active ? "checkmark.circle.fill" : "circle").font(.title3)
                                        .foregroundStyle(active ? Color.blue : .secondary)
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(choice.name).font(.headline).lineLimit(1).truncationMode(.middle)
                                        Text(choice.ambiguous ? "包含多个同名定义，请改选具体文件夹。" : choice.description)
                                            .font(.callout).foregroundStyle(.secondary).lineLimit(2).fixedSize(
                                                horizontal: false, vertical: true)
                                    }
                                    Spacer(minLength: 0)
                                }.padding(10).contentShape(Rectangle()).background(
                                    active ? Color.blue.opacity(0.12) : .clear, in: .rect(cornerRadius: 12))
                            }.buttonStyle(.plain).disabled(choice.ambiguous).help(
                                choice.path + "\n" + choice.description)
                        }
                    }
                }.frame(height: 142).background(.background.opacity(0.65), in: .rect(cornerRadius: 14))
            }
            if catalog.choices.count == 1, let choice = install.choice {
                VStack(alignment: .leading, spacing: 6) {
                    Text(choice.name).font(.headline).textSelection(.enabled)
                    Text(choice.description).lineLimit(4).font(.callout).foregroundStyle(.secondary).help(
                        choice.description)
                    if choice.ambiguous { Text("多个目录声明了相同名称，请返回并选择具体的本地文件夹。").foregroundStyle(.orange) }
                }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(13).background(.background.opacity(0.75), in: .rect(cornerRadius: 14))
            }
            HStack {
                Text("安装名称").frame(width: 66, alignment: .leading)
                TextField("可选 · 留空则使用原名", text: $install.rename).textFieldStyle(.roundedBorder)
            }
            HStack(spacing: 9) {
                Text("使用范围").frame(width: 66, alignment: .leading)
                Picker("目标项目", selection: $install.destination) {
                    Text("请选择范围").tag("")
                    Text("全局 · 所有项目").tag("global")
                    ForEach(destinations, id: \.self) { path in
                        Text(URL(filePath: path).lastPathComponent).tag(path)
                    }
                }.labelsHidden().frame(maxWidth: .infinity)
                Button("选择其他项目…") { Task { await install.pick(target: true) } }
            }
            if install.destination.hasPrefix("/") {
                Text((install.destination as NSString).abbreviatingWithTildeInPath).font(.caption.monospaced())
                    .foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle).help(install.destination)
            }
            Divider()
            Text("哪些 AI 工具可以使用？").font(.headline)
            toolOption([.open, .codex], "OpenCode 和 Codex", "两个工具共用一个目录，无法在这里单独隔离。", $install.pair)
            toolOption(
                [.claude], "Claude Code", install.pair ? "通过一个快捷链接读取同一份文件。" : "安装到 Claude Code 目录。OpenCode 也可能读取。",
                $install.claude)
        }
    }
    private var destinations: [String] {
        let value = install.destination
        return library.projects + (value.hasPrefix("/") && !library.projects.contains(value) ? [value] : [])
    }
    private func toolOption(_ tools: [Agent], _ label: String, _ note: String, _ enabled: Binding<Bool>)
        -> some View
    {
        Toggle(isOn: enabled) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(label).fontWeight(.medium)
                    Text(note).font(.callout).foregroundStyle(.secondary).fixedSize(
                        horizontal: false, vertical: true)
                }
                Spacer()
                ForEach(tools, id: \.self) { agent in AgentMark(agent: agent, size: 26) }
            }.padding(.leading, 6)
        }.toggleStyle(.checkbox)
    }

    @ViewBuilder private func review(_ p: Review) -> some View {
        let undo = install.step == .undo
        let change = undo ? (p.replacing ? "恢复上一版" : "移除本次安装") : (p.replacing ? "备份并替换" : "新增")
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Text(p.skill).font(.title3.bold()).textSelection(.enabled)
                Spacer()
                ForEach(p.tools, id: \.self) { agent in AgentMark(agent: agent, size: 27) }
            }
            Text(p.tools.map(\.rawValue).joined(separator: "、")).font(.callout)
            Text(p.project.map { "项目 · " + ($0 as NSString).abbreviatingWithTildeInPath } ?? "全局 · 所有项目").font(
                .callout
            ).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle).help(p.project ?? "所有项目")
        }.padding(15).background(.blue.opacity(0.085), in: .rect(cornerRadius: 16))
        LabeledContent(
            p.kind == "github" ? "GitHub 仓库" : "原始文件夹",
            value: p.kind == "github" ? p.source : URL(filePath: p.source).lastPathComponent
        ).lineLimit(1).help(p.source)
        Divider()
        Text("这次操作会改变什么？").font(.headline)
        Label(
            "\(change) · \(p.count) 个文件 · \(ByteCountFormatter.string(fromByteCount:Int64(p.bytes),countStyle:.file))",
            systemImage: "folder.fill")
        if let changes = p.changes {
            Text("新增 \(changes.added.count) 项，修改 \(changes.modified.count) 项，移除 \(changes.removed.count) 项")
                .font(.callout).foregroundStyle(.secondary).padding(.leading, 24)
        }
        if p.link != nil {
            Label(
                p.replacing ? "保留 Claude Code 的共享链接" : undo ? "解除 Claude Code 的共享链接" : "为 Claude Code 新增一个共享链接",
                systemImage: "link")
        }
        Label(
            undo ? "还原这项技能的来源记录" : p.lockExists ? "更新来源记录，保留其他技能的记录" : "创建锁文件，记录技能来源和版本", systemImage: "lock.fill")
        if let names = p.sensitive, !names.isEmpty {
            VStack(alignment: .leading, spacing: 7) {
                Label("这些文件可能含有密钥，复制后会随技能一起共享。", systemImage: "exclamationmark.shield.fill")
                    .foregroundStyle(.orange)
                Text(names.joined(separator: "\n")).font(.caption.monospaced()).textSelection(.enabled)
                Toggle("我已核对，仍要复制这 \(names.count) 个文件", isOn: $install.includeSensitive).toggleStyle(.checkbox)
            }.fixedSize(horizontal: false, vertical: true)
        }
        ForEach(p.warnings, id: \.self) { text in
            Label(text, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange).fixedSize(
                horizontal: false, vertical: true)
        }
        if let comparison = p.comparison {
            DisclosureGroup("对照本地与新版的 SKILL.md") { VersionComparison(text: comparison) }
        }
        DisclosureGroup("查看完整路径、文件清单和版本", isExpanded: $filesVisible) {
            VStack(alignment: .leading, spacing: 9) {
                pathRow("来源", p.source, "arrow.triangle.branch")
                pathRow("技能文件夹", p.folder, "folder.fill")
                if let link = p.link { pathRow("共享链接", link, "link") }
                pathRow("锁文件", p.lock, "lock.fill")
                if let commit = p.commit { Text("Git · " + commit) }
                Text("SHA-256 · " + p.digest)
                if let changes = p.changes {
                    ForEach(changes.removed, id: \.self) { file in Text("移除 · " + file) }
                    ForEach(changes.added, id: \.self) { file in Text("新增 · " + file) }
                    ForEach(changes.modified, id: \.self) { file in Text("修改 · " + file) }
                }
                Text(undo && !p.replacing ? "将移除的文件" : "安装后的文件").font(.headline)
                ForEach(p.files, id: \.self) { file in Text(file) }
            }.font(.caption.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
        }
        Text(undo ? "只撤销本次变更，原始文件夹和其他技能会保留。" : "安装时不会运行技能脚本。请确认来源可信。安装完成后可以在操作记录中撤销。")
            .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }
    private func pathRow(_ title: String, _ path: String, _ icon: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon).frame(width: 20).foregroundStyle(.blue)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).fontWeight(.medium)
                Text((path as NSString).abbreviatingWithTildeInPath).font(.caption.monospaced()).foregroundStyle(
                    .secondary
                ).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
    @ViewBuilder private var history: some View {
        if install.records.isEmpty && install.busy == nil {
            ContentUnavailableView(
                "还没有操作记录", systemImage: "clock.arrow.circlepath", description: Text("在技能库中添加技能后，可以在这里查看来源并撤销。")
            ).padding(.top, 100)
        } else {
            let active = Set(install.records.current.map(\.id))
            ForEach(install.records.filter(\.interrupted) + install.records.filter { !$0.interrupted }) { r in
                VStack(alignment: .leading, spacing: 7) {
                    HStack {
                        Text(r.skill).font(.headline)
                        Text(r.status == "undone" ? r.operationTitle + " · 已撤销" : r.label).foregroundStyle(
                            r.status == "installed"
                                ? Color.blue : r.status == "undone" ? Color.secondary : Color.orange
                        ).font(.callout)
                        Spacer()
                        Text(r.date).font(.caption).foregroundStyle(.secondary)
                    }
                    Text(
                        (r.project.map { URL(filePath: $0).lastPathComponent } ?? "全局") + " · "
                            + r.tools.map(\.rawValue).joined(separator: "、")
                    ).font(.callout)
                    DisclosureGroup("来源与安装位置") {
                        VStack(alignment: .leading, spacing: 9) {
                            pathRow("来源", r.source, "arrow.triangle.branch")
                            pathRow("安装位置", r.folder, "folder.fill")
                        }.padding(.vertical, 5)
                    }.font(.callout)
                    HStack {
                        Text(r.message).font(.callout).foregroundStyle(.secondary)
                        Spacer()
                        if r.interrupted {
                            Button("检查并恢复…") { Task { await install.manage(r, action: "recover", in: library) } }
                                .buttonStyle(.glassProminent)
                        } else if r.undoable && active.contains(r.id) {
                            Button(r.status == "removed" ? "从备份还原…" : "撤销…") {
                                Task { await install.undoPreview(r, in: library) }
                            }.buttonStyle(
                                .glass)
                        }
                    }
                }.padding(15).background(.background.opacity(0.75), in: .rect(cornerRadius: 15))
            }
        }
    }
    private var footer: some View {
        HStack {
            if [.select, .preview, .undo, .update].contains(install.step) {
                Button("上一步") { install.back() }.disabled(install.busy != nil)
            }
            Spacer()
            Button(
                install.plan?.maintenance == "recover"
                    ? "保留现状" : [.history, .updates].contains(install.step) && install.busy == nil ? "完成" : "取消"
            ) { install.cancel() }.keyboardShortcut(.cancelAction)
                .disabled(!install.cancellable)
            Group {
                switch install.step {
                case .source:
                    if install.kind == "local" && install.folder.isEmpty {
                        Button("选择文件夹…") { Task { await install.pick(target: false) } }
                    } else {
                        Button(install.kind == "local" ? "重新读取" : "读取仓库") { Task { await install.resolve() } }
                            .disabled(
                                install.kind == "github"
                                    && install.github.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                case .select: Button("预览安装") { Task { await install.preview() } }.disabled(!install.ready)
                case .preview, .undo, .update:
                    Button(install.step == .undo ? (maintenanceReview?.confirmation ?? "确认撤销") : title) {
                        Task { await install.confirm(in: library) }
                    }
                    .disabled(!install.canConfirm)
                case .maintenance:
                    if install.plan?.maintenance == "remove" {
                        Button("确认移除", role: .destructive) { Task { await install.confirm(in: library) } }.tint(
                            .red)
                    } else {
                        Button(install.plan?.confirmation ?? "确认") { Task { await install.confirm(in: library) } }
                    }
                case .updates:
                    if !install.remotes.isEmpty {
                        Button("检查全部") { Task { await install.check(install.remotes, in: library) } }
                    }
                case .history: EmptyView()
                }
            }.buttonStyle(.glassProminent).disabled(install.busy != nil)
        }
    }
}
