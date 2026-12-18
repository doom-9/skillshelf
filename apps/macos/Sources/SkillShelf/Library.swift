import AppKit
import SwiftUI

struct Library: Decodable, Sendable {
    var items: [Skill] = []
    var notices: [Notice] = []
    var receipts: [Receipt] = []
    var checks: [UpdateCheck] = []

    struct Notice: Decodable, Sendable {
        let project: String?
        let path: String
        let message: String
    }
}

enum Agent: String, Decodable, CaseIterable, Sendable {
    case open = "OpenCode"
    case codex = "Codex"
    case claude = "Claude Code"

    var symbol: String {
        switch self {
        case .open: "square.inset.filled"
        case .codex: "cloud.fill"
        case .claude: "rays"
        }
    }
    var color: Color {
        switch self {
        case .open: .primary
        case .codex: .blue
        case .claude: .orange
        }
    }
}

struct Skill: Identifiable, Decodable, Sendable {
    struct Entry: Decodable, Sendable {
        let path, root: String
        let tools: [Agent]
        let linked, global: Bool
    }

    struct Source: Decodable, Sendable {
        let name, description, target: String
        let fingerprint, issue: String?
        let entries: [Entry]

        var origin: String {
            if fingerprint == nil { return "未读取" }
            if target.contains(".app/Contents/") { return "应用内置" }
            if target.contains("/.skills-manager/skills/") { return "Skills Manager" }
            if entries.allSatisfy(\.linked) { return "外部链接" }
            return "本地文件"
        }
    }

    struct Route: Identifiable, Decodable, Sendable {
        enum State: String, Decodable, Sendable { case expected, multiple, unknown, unavailable }
        let tool: Agent
        let state: State
        let source: Int?
        let reason: String
        var id: Agent { tool }
    }

    enum Status: String, Decodable, Sendable {
        case normal, shared, conflict, duplicate, problem
        var title: String {
            switch self {
            case .normal: "正常"
            case .shared: "共享"
            case .conflict: "同名冲突"
            case .duplicate: "独立副本"
            case .problem: "待检查"
            }
        }
        var color: Color {
            switch self {
            case .normal: .green
            case .shared: .blue
            default: .orange
            }
        }
    }

    let id, skillID: String
    let aliases: [String]
    let project: String?
    let files: [Source]
    let routes: [Route]
    let status: Status
    var needsAttention: Bool { [.conflict, .duplicate, .problem].contains(status) }
    var scope: String { project.map { URL(filePath: $0).lastPathComponent } ?? "全局" }
    var name: String {
        if let title = files.first?.name, !title.isEmpty, title != skillID { return title }
        // Localized presentation only. The original ID and description remain accessible.
        if let label = Self.knownTitles[skillID] { return label }
        return skillID.replacingOccurrences(of: "-", with: " ").replacingOccurrences(of: "_", with: " ")
            .capitalized
    }
    private static let knownTitles = [
        "ego-browser": "Ego 浏览器", "agent-browser": "浏览器助手", "skill-creator": "技能创建助手",
        "web-design-guidelines": "网页设计规范", "vercel-react-best-practices": "React 最佳实践",
        "order-weekly-report": "订单周报",
        "tiktok-sea-post-listing-ops": "TikTok 上架后运营", "tiktok-sea-product-selection": "TikTok 东南亚选品",
    ]
    var origin: String { files.count > 1 ? "\(files.count) 个来源" : files.first?.origin ?? "未知" }
    var label: String {
        if status == .problem && files.contains(where: { $0.fingerprint == nil }) { return "未读取" }
        return status.title
    }
    var icon: (String, Color) {
        let text = skillID.lowercased()
        if text.contains("browser") { return ("safari.fill", .blue) }
        if text.contains("creator") || text.contains("writing") { return ("wand.and.stars", .purple) }
        if text.contains("product") || text.contains("select") { return ("bag.fill", .pink) }
        if text.contains("ops") || text.contains("analys") { return ("chart.bar.fill", .teal) }
        if text.contains("design") { return ("square.3.layers.3d", .indigo) }
        if text.contains("code") || text.contains("review") {
            return ("chevron.left.forwardslash.chevron.right", .mint)
        }
        return (
            "puzzlepiece.extension.fill",
            [.indigo, .teal, .pink, .orange, .blue][text.utf8.reduce(0) { ($0 + Int($1)) % 5 }]
        )
    }
    func contains(_ term: String) -> Bool {
        term.isEmpty
            || (aliases + [name, scope, origin] + files.map(\.name)).contains {
                $0.localizedCaseInsensitiveContains(term)
            }
    }
}

enum SectionChoice: Hashable {
    case all, global, attention
    case tool(Agent)
    case project(String)
    var title: String {
        switch self {
        case .all: "我的技能"
        case .global: "全局技能"
        case .attention: "需要关注"
        case .tool(let agent): agent.rawValue
        case .project(let path): URL(filePath: path).lastPathComponent
        }
    }
}

@MainActor @Observable
final class LibraryModel {
    private let engine: Engine
    let installer: InstallModel
    private let defaults: UserDefaults?
    private let storageKey = "library.workspaces.v1"
    private(set) var projects: [String]
    private(set) var library = Library()
    private(set) var selection: SectionChoice = .all
    private(set) var refreshing = false
    private(set) var error: String?
    private(set) var scanned: Date?
    var selectedID: String?
    var search = "" { didSet { ensureSelection() } }
    var descending = false

    init(home: URL = FileManager.default.homeDirectoryForCurrentUser, defaults: UserDefaults? = .standard) {
        engine = Engine(libraryHome: home)
        installer = InstallModel(home: home)
        self.defaults = defaults
        // Preserve workspaces from the pre-release builds without changing their preferences.
        let previous = defaults?.persistentDomain(forName: "local.skillshelf.lab")?[storageKey] as? [String]
        projects = defaults?.stringArray(forKey: storageKey) ?? previous ?? []
    }

    var issues: Int { library.items.filter(\.needsAttention).count + library.notices.count + interrupted.count }
    var interrupted: [Receipt] { library.receipts.filter(\.interrupted) }
    var updateCount: Int {
        let active = Set(library.receipts.current.filter { $0.status == "installed" }.map(\.id))
        return library.checks.filter { active.contains($0.operation) && $0.available && $0.stale != true }.count
    }
    func managed(_ skill: Skill) -> Receipt? {
        guard skill.files.count == 1, let file = skill.files.first else { return nil }
        return library.receipts.current.first { r in
            r.status == "installed" && file.target == r.folder + "/SKILL.md"
                && skill.project == r.project.map { projectPath(URL(filePath: $0)) }
        }
    }
    var notices: [Library.Notice] {
        switch selection {
        case .global: library.notices.filter { $0.project == nil }
        case .project(let path): library.notices.filter { $0.project == nil || $0.project == path }
        default: library.notices
        }
    }

    var filtered: [Skill] {
        let rows: [Skill]
        switch selection {
        case .all: rows = library.items
        case .global: rows = library.items.filter { $0.project == nil }
        case .attention: rows = library.items.filter(\.needsAttention)
        case .tool(let agent): rows = library.items.filter { $0.routes.contains { $0.tool == agent } }
        case .project(let path):
            let local = library.items.filter { $0.project == path }
            let overrides = Set(local.flatMap(\.aliases))
            rows = local + library.items.filter { $0.project == nil && overrides.isDisjoint(with: $0.aliases) }
        }
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        return rows.filter { $0.contains(term) }.sorted { a, b in
            let order = a.name.localizedStandardCompare(b.name)
            if order == .orderedSame { return a.id < b.id }
            return order == (descending ? .orderedDescending : .orderedAscending)
        }
    }
    var selected: Skill? { filtered.first { $0.id == selectedID } }
    func count(_ agent: Agent) -> Int { library.items.filter { $0.routes.contains { $0.tool == agent } }.count }
    func choose(_ section: SectionChoice) {
        selection = section
        selectedID = nil
        search = ""
    }
    private func ensureSelection() {
        let rows = filtered
        if !rows.contains(where: { $0.id == selectedID }) { selectedID = rows.first?.id }
    }
    func move(_ delta: Int) {
        let rows = filtered
        guard let i = rows.firstIndex(where: { $0.id == selectedID }), rows.indices.contains(i + delta) else {
            return
        }
        selectedID = rows[i + delta].id
    }

    func refresh() async {
        guard !refreshing else { return }
        refreshing = true
        defer { refreshing = false }
        do {
            library = try await engine.library(projects: projects)
            scanned = Date()
            error = nil
            ensureSelection()
        } catch {
            self.error = "\(error.localizedDescription) 请重新扫描。"
        }
    }

    func pickFolder() {
        let panel = NSOpenPanel()
        panel.title = "添加项目"
        panel.message = "只查看项目和上级目录中的标准技能文件夹。不会修改项目文件。"
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = false
        panel.prompt = "添加项目"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task { await addProject(url) }
    }

    private func projectPath(_ url: URL) -> String {
        url.standardizedFileURL.resolvingSymlinksInPath().path
    }

    func addProject(_ url: URL) async {
        guard !refreshing else { return }
        let path = projectPath(url)
        if !projects.contains(path) {
            projects.append(path)
            defaults?.set(projects, forKey: storageKey)
        }
        choose(.project(path))
        await refresh()
    }

    func forget(_ path: String) async {
        guard !refreshing else { return }
        let stored = projects.contains(path) ? path : projectPath(URL(filePath: path))
        projects.removeAll { $0 == stored }
        defaults?.set(projects, forKey: storageKey)
        if selection == .project(stored) { choose(.all) }
        await refresh()
    }
    func stop() async {
        await installer.stop()
        await engine.stop()
    }
}
