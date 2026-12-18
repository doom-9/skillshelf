import AppKit
import SwiftUI

struct Catalog: Decodable, Sendable {
    struct Choice: Decodable, Identifiable, Sendable {
        let name, description, path: String
        let ambiguous: Bool
        var id: String { name }
    }
    let location, kind: String
    let choices: [Choice]
}

struct Review: Decodable, Sendable {
    struct Changes: Decodable, Sendable {
        let added, modified, removed: [String]
    }
    let ticket, skill, source, kind, folder, lock, digest: String
    let project, link, commit: String?
    let tools: [Agent]
    let files, warnings: [String]
    let changes: Changes?
    struct Comparison: Decodable, Sendable { let local, remote: String }
    let comparison: Comparison?
    let maintenance, action: String?
    let progress: [String]?
    let sensitive: [String]?
    let bytes, count: Int
    let replacing, lockExists: Bool
}

struct Receipt: Decodable, Sendable, Identifiable {
    let id, skill, source, folder, status, message, created: String
    let project: String?
    let kind: String
    let action, link, commit: String?
    let tools: [Agent]
    let replacing: Bool
    var interrupted: Bool { ["applying", "undoing", "partial"].contains(status) }
    var undoable: Bool { status == "installed" || status == "removed" }
    var operationTitle: String {
        switch action {
        case "update": "更新"
        case "share": "添加共享"
        case "unlink": "解除共享"
        case "remove": "移除"
        default: replacing ? "替换" : "安装"
        }
    }
    var label: String {
        switch status {
        case "installed": "已" + operationTitle
        case "removed": "已移除"
        case "undone": "已撤销"
        case "failed": "未完成"
        default: "需要检查"
        }
    }
    var date: String { Self.format(created) }
    static func format(_ created: String) -> String {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return parser.date(from: created)?.formatted(date: .abbreviated, time: .shortened) ?? created
    }
}

extension Array where Element == Receipt {
    // A removed item shadows previous installs until the user restores it.
    var current: [Receipt] {
        var visited = Set<String>()
        return filter { !["failed", "undone"].contains($0.status) && visited.insert($0.folder).inserted }
    }
}

struct UpdateCheck: Decodable, Sendable {
    let operation, checked, digest: String
    let commit: String?
    let available, edited: Bool
    let stale: Bool?
    let changes, localChanges: Review.Changes
}

private struct ReceiptList: Decodable, Sendable {
    let receipts: [Receipt]
    let checks: [UpdateCheck]
}
private struct Discard: Decodable, Sendable { let discarded: Bool }

@MainActor @Observable
final class InstallModel {
    enum Step { case source, select, preview, history, undo, updates, update, maintenance }
    private let engine: Engine
    private var session = UUID()
    private var fromHistory = false
    private var toastTask: Task<Void, Never>?
    private var cleanup: Task<Void, Never>?
    private var projects: [String] = []
    var presenting = false
    var step: Step = .source
    var kind = "local"
    var folder = ""
    var github = ""
    var catalog: Catalog?
    var name = ""
    var rename = ""
    var destination = ""
    var pair = true
    var claude = true
    var plan: Review?
    var includeSensitive = false
    var records: [Receipt] = []
    var checks: [UpdateCheck] = []
    var copyName: [String: String] = [:]
    var focusUpdate: String?
    var checkErrors: [String: String] = [:]
    var remotes: [Receipt] { records.current.filter { $0.status == "installed" && $0.kind == "github" } }
    var cancellable: Bool { busy == nil || [.source, .select, .updates].contains(step) }
    var noticeTitle: String?
    var notice: Receipt?
    var busy: String?
    var error: String?
    var choice: Catalog.Choice? { catalog?.choices.first { $0.name == name } }
    var ready: Bool { choice?.ambiguous == false && !destination.isEmpty && (pair || claude) }
    var canConfirm: Bool { plan != nil && (plan?.sensitive?.isEmpty != false || includeSensitive) }

    init(home: URL) { engine = Engine(libraryHome: home, installer: true) }

    func start(in library: LibraryModel) {
        guard !presenting else { return }
        session = UUID()
        error = nil
        busy = nil
        notice = nil
        plan = nil
        catalog = nil
        kind = "local"
        folder = ""
        github = ""
        name = ""
        rename = ""
        projects = library.projects
        if case .project(let path) = library.selection { destination = path } else { destination = "" }
        pair = true
        claude = true
        step = .source
        presenting = true
    }

    func drop(_ items: [URL], in library: LibraryModel) async {
        if !presenting { start(in: library) }
        guard step == .source, busy == nil else { return }
        guard items.count == 1, let item = items.first, item.isFileURL else {
            error = "请一次拖入一个本地技能文件夹。"
            return
        }
        kind = "local"
        folder = item.path
        await resolve()
    }

    func pick(target: Bool) async {
        let panel = NSOpenPanel()
        panel.title = target ? "选择安装项目" : "选择技能文件夹"
        panel.message = target ? "安装成功后，项目会加入工作空间。" : "选择包含 SKILL.md 的文件夹或一个技能合集。"
        panel.prompt = target ? "选择项目" : "读取技能"
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        if target {
            destination = url.standardizedFileURL.resolvingSymlinksInPath().path
        } else {
            folder = url.path
            kind = "local"
            await resolve()
        }
    }

    func resolve() async {
        guard busy == nil else { return }
        let request = session
        error = nil
        busy = kind == "local" ? "正在读取技能说明…" : "正在下载公开仓库快照并查找技能…"
        defer { if session == request { busy = nil } }
        do {
            await cleanup?.value
            guard session == request else { return }
            let response: Catalog = try await engine.request(
                "source.resolve", params: .init(kind: kind, location: kind == "local" ? folder : github))
            guard session == request else { return }
            catalog = response
            name = response.choices.count == 1 ? response.choices[0].name : ""
            rename = ""
            step = .select
        } catch { if session == request { self.error = error.localizedDescription } }
    }

    func preview() async {
        guard ready, busy == nil else { return }
        let request = session
        includeSensitive = false
        busy = "正在核对文件、快捷链接和已有记录…"
        error = nil
        defer { if session == request { busy = nil } }
        do {
            let global = destination == "global"
            let result: Review = try await engine.request(
                "install.preview",
                params: .init(
                    projects: projects, name: name, rename: rename.trimmingCharacters(in: .whitespacesAndNewlines),
                    scope: global ? "global" : "project", project: global ? nil : destination, pair: pair,
                    claude: claude))
            guard session == request else { return }
            plan = result
            step = .preview
        } catch { if session == request { self.error = error.localizedDescription } }
    }

    func loadHistory() async {
        guard busy == nil else { return }
        step = .history
        error = nil
        presenting = true
        notice = nil
        busy = "正在读取操作记录…"
        defer { busy = nil }
        do {
            let result: ReceiptList = try await engine.request("history.list")
            records = result.receipts
            checks = result.checks
        } catch { self.error = error.localizedDescription }
    }

    func showUpdates(in library: LibraryModel, for item: Receipt? = nil) {
        guard !presenting, busy == nil else { return }
        session = UUID()
        plan = nil
        error = nil
        notice = nil
        records = library.library.receipts
        checks = library.library.checks
        focusUpdate = item?.id
        copyName = [:]
        checkErrors = [:]
        step = .updates
        presenting = true
    }

    func check(_ items: [Receipt], in library: LibraryModel) async {
        guard step == .updates, busy == nil, !items.isEmpty else { return }
        let token = session
        error = nil
        defer { if token == session { busy = nil } }
        await cleanup?.value
        for (index, item) in items.enumerated() {
            guard token == session, step == .updates else { return }
            busy = "正在检查 \(item.skill) · \(index+1)/\(items.count)"
            checkErrors[item.id] = nil
            do {
                let check: UpdateCheck = try await engine.request(
                    "update.check", params: .init(operation: item.id))
                guard token == session else { return }
                checks.removeAll { $0.operation == item.id }
                checks.append(check)
            } catch { if token == session { checkErrors[item.id] = error.localizedDescription } }
        }
        await library.refresh()
        if token == session {
            checks = library.library.checks
            records = library.library.receipts
        }
    }

    func previewUpdate(_ check: UpdateCheck, in library: LibraryModel, copy: Bool) async {
        guard busy == nil, step == .updates else { return }
        let token = session
        error = nil
        includeSensitive = false
        busy = "正在核对远程快照和本地文件…"
        defer { if token == session { busy = nil } }
        do {
            let alias = copy ? copyName[check.operation]?.trimmingCharacters(in: .whitespacesAndNewlines) : nil
            if copy && (alias ?? "").isEmpty { throw LabFailure("请为独立副本填写一个新名称。") }
            let review: Review = try await engine.request(
                "update.preview",
                params: .init(
                    projects: library.projects, rename: alias, operation: check.operation, digest: check.digest))
            guard token == session else { return }
            plan = review
            step = .update
        } catch { if token == session { self.error = error.localizedDescription } }
    }

    func manage(_ item: Receipt, action: String, in library: LibraryModel) async {
        guard busy == nil else { return }
        fromHistory = presenting && step == .history
        if !fromHistory {
            records = library.library.receipts
            step = .history
        }
        presenting = true
        notice = nil
        error = nil
        plan = nil
        includeSensitive = false
        busy = "正在检查文件、链接和来源记录…"
        defer { busy = nil }
        do {
            await cleanup?.value
            plan = try await engine.request(
                "manage.preview", params: .init(projects: library.projects, operation: item.id, action: action))
            step = .maintenance
        } catch { self.error = error.localizedDescription }
    }

    func undoPreview(_ receipt: Receipt, in library: LibraryModel) async {
        guard busy == nil else { return }
        fromHistory = presenting && step == .history
        if !fromHistory {
            step = .history
            records = [receipt]
        }
        busy = "正在比对安装后的文件…"
        error = nil
        presenting = true
        notice = nil
        defer { busy = nil }
        do {
            await cleanup?.value
            plan = try await engine.request(
                "undo.preview", params: .init(projects: library.projects, operation: receipt.id))
            step = .undo
        } catch { self.error = error.localizedDescription }
    }

    func confirm(in library: LibraryModel) async {
        guard let plan, canConfirm, busy == nil, [.preview, .undo, .maintenance, .update].contains(step) else {
            return
        }
        let undo = step == .undo
        let method = undo ? "undo.apply" : step == .maintenance ? "manage.apply" : "install.apply"
        busy = plan.maintenance != nil ? "正在执行并核对变更…" : undo ? "正在核对并恢复文件…" : "正在安装技能并核对文件入口…"
        error = nil
        defer { busy = nil }
        do {
            let result: Receipt = try await engine.request(
                method,
                params: .init(ticket: plan.ticket, includeSensitive: includeSensitive))
            busy = "正在刷新技能库…"
            if !undo, plan.maintenance == nil, let path = result.project {
                await library.addProject(URL(filePath: path))
            } else {
                if !undo && plan.maintenance == nil { library.choose(.global) }
                await library.refresh()
            }
            if plan.maintenance != "remove" && (!undo || result.replacing || plan.maintenance != nil) {
                library.selectedID =
                    library.filtered.first { $0.aliases.contains(result.skill) }?.id ?? library.selectedID
            }
            presenting = false
            self.plan = nil
            catalog = nil
            toastTask?.cancel()
            noticeTitle = plan.maintenance == "recover" ? "已恢复" : nil
            notice = result
            toastTask = Task { [weak self] in
                do {
                    try await Task.sleep(for: .seconds(8))
                    self?.notice = nil
                } catch {}
            }
        } catch {
            self.error = error.localizedDescription
            self.plan = nil
            step = step == .update ? .updates : undo || step == .maintenance ? .history : .select
            await library.refresh()
            records = library.library.receipts
        }
    }

    func back() {
        error = nil
        plan = nil
        switch step {
        case .select: step = .source
        case .preview: step = .select
        case .update: step = .updates
        case .undo, .maintenance: if fromHistory { step = .history } else { cancel() }
        default: cancel()
        }
    }
    func cancel() {
        guard cancellable else { return }
        session = UUID()
        presenting = false
        busy = nil
        catalog = nil
        plan = nil
        error = nil
        cleanup = Task { [engine] in let _: Discard? = try? await engine.request("source.discard") }
    }
    func stop() async {
        await cleanup?.value
        await engine.stop()
    }
}
