import AppKit
import SwiftUI

struct LibraryView: View {
    @State private var model: LibraryModel
    @State private var sidebar = true
    @State private var grid = false
    @State private var lab = false
    @State private var showHelp = false
    @State private var showNotices = false
    @State private var inspecting: Skill?
    @State private var dropping = false
    @State private var showIntro = !UserDefaults.standard.bool(forKey: "introduction.dismissed")
    @FocusState private var focus: Focus?
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    private let fixture: URL?
    enum Focus { case search, skills }

    init() {
        if CommandLine.arguments.contains("--verify-library"),
            let path = ProcessInfo.processInfo.environment["SKILLSHELF_FIXTURE"]
        {
            let home = URL(filePath: path)
            fixture = home
            _model = State(initialValue: LibraryModel(home: home, defaults: nil))
        } else {
            fixture = nil
            _model = State(initialValue: LibraryModel())
        }
    }

    var body: some View {
        @Bindable var install = model.installer
        return HStack(spacing: 0) {
            if sidebar { navigation.padding(.vertical, 10).padding(.leading, 10) }
            VStack(spacing: 0) {
                toolbar
                HStack(alignment: .top, spacing: 19) {
                    collection.frame(maxWidth: .infinity, maxHeight: .infinity)
                    if let skill = model.selected {
                        Inspector(skill: skill, library: model) { inspecting = skill }
                            .id(skill.id)
                            .frame(minWidth: 265, idealWidth: 306, maxWidth: 318, maxHeight: .infinity)
                            .glassEffect(.regular, in: .rect(cornerRadius: 25))
                    }
                }
            }
            .padding(.horizontal, 22).padding(.bottom, 20)
        }
        .frame(minWidth: 975, minHeight: 615)
        .background {
            if !reduceTransparency {
                LinearGradient(
                    stops: [
                        .init(color: .cyan.opacity(0.19), location: 0),
                        .init(color: .blue.opacity(0.045), location: 0.26),
                        .init(color: .clear, location: 0.62), .init(color: .indigo.opacity(0.10), location: 1),
                    ], startPoint: .leading, endPoint: .trailing
                ).ignoresSafeArea()
            }
        }
        .ignoresSafeArea(.container, edges: .top)
        .overlay(alignment: .bottom) {
            if let notice = install.notice {
                HStack(spacing: 12) {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                    Text("\(install.noticeTitle ?? notice.label) · \(notice.skill)").fontWeight(.medium).lineLimit(
                        1)
                    if notice.undoable && install.noticeTitle == nil {
                        Button(notice.status == "removed" ? "还原" : "撤销") {
                            Task { await install.undoPreview(notice, in: model) }
                        }.buttonStyle(.link)
                    }
                    Button {
                        install.notice = nil
                    } label: {
                        Image(systemName: "xmark")
                    }.buttonStyle(.plain).accessibilityLabel("关闭提示")
                }.padding(.horizontal, 20).padding(.vertical, 13).glassEffect(.regular, in: .capsule).padding(
                    .bottom, 24)
            }
        }
        .overlay {
            if dropping {
                ZStack {
                    RoundedRectangle(cornerRadius: 22).fill(.blue.opacity(0.1)).stroke(
                        .blue, style: .init(lineWidth: 2, dash: [7, 6]))
                    Label("松开以读取技能文件夹", systemImage: "folder.badge.plus").font(.headline).padding().glassEffect()
                }.padding(14).allowsHitTesting(false)
            }
        }
        .dropDestination(for: URL.self, isEnabled: !install.presenting && !lab && !model.refreshing) { urls, _ in
            dropping = false
            Task { await install.drop(urls, in: model) }
        }
        .onDropSessionUpdated { session in dropping = session.phase == .active }
        .sheet(isPresented: $install.presenting) { InstallSheet(install: install, library: model) }
        .task {
            await model.refresh()
            if let fixture {
                await verifyLibrary(model, home: fixture, setGrid: { grid = $0 }, inspect: { inspecting = $0 })
            }
        }
        .sheet(item: $inspecting) { skill in SourceSheet(skill: skill) }
        .onDisappear { Task { await model.stop() } }
        .sheet(isPresented: $lab) {
            VStack(spacing: 0) {
                LabView().frame(width: 850, height: 530)
                Button("返回技能库") { lab = false }.keyboardShortcut(.cancelAction).padding(.bottom, 18)
            }
        }
        .sheet(isPresented: $showNotices) {
            VStack(alignment: .leading, spacing: 16) {
                Text("未完整检查的位置").font(.title2.bold())
                ScrollView {
                    ForEach(Array(model.notices.enumerated()), id: \.offset) { _, warning in
                        VStack(alignment: .leading, spacing: 5) {
                            Label(warning.message, systemImage: "exclamationmark.triangle").foregroundStyle(
                                .orange)
                            Text(warning.path).font(.callout.monospaced()).textSelection(.enabled)
                        }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 6)
                    }
                }
                Text("请在访达中核对路径和读取权限。未显示的位置仍可能有技能。")
                    .foregroundStyle(.secondary)
                HStack {
                    Button("关闭") { showNotices = false }.keyboardShortcut(.cancelAction)
                    Spacer()
                    Button("重新检查") {
                        showNotices = false
                        Task { await model.refresh() }
                    }.buttonStyle(.glassProminent)
                }
            }.padding(24).frame(width: 510, height: 350)
        }
    }

    private var navigation: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Spacer()
                toggleSidebar
            }.padding(.top, 7).padding(.trailing, 3)
            HStack(spacing: 10) {
                SkillTile(symbol: "square.3.layers.3d", color: .blue, size: 35)
                Text("SkillShelf").font(.system(size: 21, weight: .bold))
            }.padding(.leading, 9).padding(.top, 16).padding(.bottom, 23)
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    navRow(.all, "square.grid.2x2.fill", count: model.library.items.count)
                    navRow(.global, "globe")
                    Button {
                        model.installer.showUpdates(in: model)
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "arrow.down.circle").font(.system(size: 16, weight: .medium))
                                .foregroundStyle(.blue).frame(width: 21)
                            Text("可用更新").font(.system(size: 14))
                            Spacer()
                            if model.updateCount > 0 {
                                Text("\(model.updateCount)").font(.callout).foregroundStyle(.blue)
                            }
                        }.frame(height: 40).padding(.horizontal, 11).contentShape(Rectangle())
                    }.buttonStyle(.plain).keyboardShortcut("u", modifiers: [.command, .shift]).disabled(
                        model.refreshing)
                    navRow(.attention, "exclamationmark.triangle", count: model.issues)
                    Button {
                        Task { await model.installer.loadHistory() }
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "clock.arrow.circlepath").font(.system(size: 16, weight: .medium))
                                .foregroundStyle(.blue).frame(width: 21)
                            Text("操作记录").font(.system(size: 14))
                            Spacer()
                        }.frame(height: 40).padding(.horizontal, 11).contentShape(Rectangle())
                    }.buttonStyle(.plain).keyboardShortcut("h", modifiers: [.command, .shift])
                    sectionTitle("AI 工具")
                    ForEach(Agent.allCases, id: \.self) { agent in
                        navRow(.tool(agent), agent.symbol, count: model.count(agent))
                    }
                    HStack {
                        sectionTitle("工作空间")
                        Spacer()
                        Button {
                            model.pickFolder()
                        } label: {
                            Image(systemName: "plus").frame(width: 22, height: 22)
                        }
                        .buttonStyle(.plain).foregroundStyle(.secondary).disabled(model.refreshing)
                        .accessibilityLabel("添加项目").help("添加项目").keyboardShortcut("o").padding(.top, 17).padding(
                            .trailing, 8)
                    }
                    if model.projects.isEmpty {
                        Button {
                            model.pickFolder()
                        } label: {
                            Label("选择项目文件夹", systemImage: "folder.badge.plus")
                                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).frame(
                                    height: 37)
                        }.buttonStyle(.plain).foregroundStyle(.secondary).disabled(model.refreshing)
                    }
                    ForEach(model.projects, id: \.self) { path in
                        navRow(.project(path), "folder").help(path)
                            .contextMenu { forgetButton(path) }
                    }
                }.padding(.horizontal, 2)
            }.scrollIndicators(.hidden)
            Divider().padding(.vertical, 10)
            HStack {
                Button {
                    lab = true
                } label: {
                    Label("安装测试", systemImage: "testtube.2")
                }
                .buttonStyle(.plain).help("打开独立临时项目，测试安装与撤销")
                Spacer()
                Button {
                    showHelp = true
                } label: {
                    Image(systemName: "info.circle").frame(width: 26, height: 26)
                }
                .buttonStyle(.plain).accessibilityLabel("关于扫描范围").help("关于扫描范围")
                .popover(isPresented: $showHelp, arrowEdge: .trailing) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(
                            "SkillShelf \(Bundle.main.object(forInfoDictionaryKey: "SkillShelfVersion") as? String ?? "")"
                        ).font(.headline)
                        Text("扫描只读。在技能详情管理共享或移除技能，在“可用更新”手动检查 GitHub 来源。操作记录可以撤销变更或恢复中断的操作。")
                        Text("工具标识表示文件入口。优先级按默认目录规则推断，实际加载还取决于工具版本、权限和配置。未列出系统内置、插件或远程技能。")
                        Text("安装测试在独立的临时目录中进行。").foregroundStyle(.secondary)
                        Link("GitHub 项目与安装说明", destination: URL(string: "https://github.com/doom-9/skillshelf")!)
                        Link(
                            "下载新版 SkillShelf",
                            destination: URL(string: "https://github.com/doom-9/skillshelf/releases")!)
                        Button("重新显示使用引导") {
                            showHelp = false
                            showIntro = true
                        }
                    }.frame(width: 285).padding(18)
                }
            }.padding(.horizontal, 10).padding(.bottom, 13).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 11).frame(width: 211)
        .glassEffect(.regular, in: .rect(cornerRadius: 22))
    }

    private var toggleSidebar: some View {
        Button {
            sidebar.toggle()
        } label: {
            Image(systemName: "sidebar.left").font(.system(size: 16)).frame(width: 30, height: 26)
        }
        .buttonStyle(.plain).foregroundStyle(.secondary).help("切换侧边栏").accessibilityLabel("切换侧边栏")
        .keyboardShortcut("s", modifiers: [.command, .control])
    }
    private func sectionTitle(_ title: String) -> some View {
        Text(title).font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
            .padding(.leading, 12).padding(.top, 22).padding(.bottom, 5)
    }
    private func navRow(_ choice: SectionChoice, _ icon: String, count: Int? = nil) -> some View {
        let active = choice == model.selection
        return Button {
            model.choose(choice)
            focus = .skills
        } label: {
            HStack(spacing: 10) {
                if case .tool(let agent) = choice {
                    AgentMark(agent: agent, size: 21)
                } else {
                    Image(systemName: icon).font(.system(size: 16, weight: .medium)).foregroundStyle(.blue).frame(
                        width: 21)
                }
                Text(choice.title).font(.system(size: 14, weight: active ? .semibold : .regular)).lineLimit(1)
                    .truncationMode(.middle)
                Spacer(minLength: 0)
                if let count, count > 0 {
                    Text(count.formatted()).font(.system(size: 12, weight: .medium)).monospacedDigit()
                        .foregroundStyle(choice == .attention ? Color.orange : Color.secondary)
                        .padding(.horizontal, 6).frame(height: 20)
                        .background(choice == .attention ? Color.orange.opacity(0.13) : .clear, in: .capsule)
                }
            }.frame(height: 40).padding(.horizontal, 11)
                .foregroundStyle(active ? Color.blue : Color.primary)
                .background(
                    active ? Color(nsColor: .controlBackgroundColor).opacity(0.8) : .clear,
                    in: .rect(cornerRadius: 13)
                )
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
    }

    private var toolbar: some View {
        @Bindable var binding = model
        return HStack(spacing: 13) {
            if !sidebar { toggleSidebar.padding(.leading, 60) }
            Text(model.selection.title).font(.system(size: 25, weight: .bold)).lineLimit(1).truncationMode(.middle)
            if case .project(let path) = model.selection {
                Menu {
                    forgetButton(path)
                } label: {
                    Image(systemName: "ellipsis.circle")
                }.menuStyle(.borderlessButton).fixedSize().help(path)
            }
            Spacer(minLength: 0)
            HStack(spacing: 6) {
                Button {
                    focus = .search
                } label: {
                    Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                }
                .buttonStyle(.plain).keyboardShortcut("f").accessibilityLabel("搜索技能")
                TextField("搜索技能", text: $binding.search).textFieldStyle(.plain).focused($focus, equals: .search)
                    .onExitCommand {
                        model.search = ""
                        focus = .skills
                    }
                if model.search.isEmpty {
                    Button("⌘ F") { focus = .search }.buttonStyle(.plain).font(.caption).foregroundStyle(
                        .secondary)
                } else {
                    Button {
                        model.search = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                    }.buttonStyle(.plain).foregroundStyle(.secondary).accessibilityLabel("清除搜索")
                }
            }.padding(.horizontal, 13).frame(minWidth: 146, idealWidth: 206, maxWidth: 224).frame(height: 36)
                .glassEffect(.regular, in: .capsule)
                .overlay(Capsule().stroke(focus == .search ? Color.blue.opacity(0.7) : .clear, lineWidth: 2))
            HStack(spacing: 2) {
                modeButton(false, "list.bullet", "列表")
                modeButton(true, "square.grid.2x2", "网格")
            }.padding(3).glassEffect(.regular, in: .capsule)
            Button {
                model.installer.start(in: model)
            } label: {
                Label("添加技能", systemImage: "plus").fontWeight(.medium)
            }
            .buttonStyle(.glassProminent).controlSize(.large).disabled(model.refreshing)
            .keyboardShortcut("n").help("从本地文件夹或公开 GitHub 仓库添加技能")
        }.frame(height: 82).padding(.top, 3)
    }
    private func modeButton(_ isGrid: Bool, _ icon: String, _ title: String) -> some View {
        Button {
            grid = isGrid
        } label: {
            Image(systemName: icon).font(.system(size: 14, weight: .medium)).frame(width: 36, height: 29)
                .foregroundStyle(isGrid == grid ? Color.blue : .secondary)
                .background(isGrid == grid ? Color(nsColor: .controlBackgroundColor) : .clear, in: .capsule)
        }.buttonStyle(.plain).accessibilityLabel(title).help(title).accessibilityAddTraits(
            isGrid == grid ? .isSelected : [])
    }
    private func forgetButton(_ path: String) -> some View {
        Button("从列表移除，保留项目文件", systemImage: "folder.badge.minus") {
            Task { await model.forget(path) }
        }.disabled(model.refreshing)
    }

    private var collection: some View {
        let rows = model.filtered
        return VStack(alignment: .leading, spacing: 8) {
            if showIntro && model.selection == .all && model.search.isEmpty && model.interrupted.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Label("第一次使用 SkillShelf", systemImage: "hand.wave.fill").font(.headline)
                        Spacer()
                        Button {
                            showIntro = false
                            if fixture == nil { UserDefaults.standard.set(true, forKey: "introduction.dismissed") }
                        } label: {
                            Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
                        }
                        .buttonStyle(.plain).accessibilityLabel("关闭引导")
                    }
                    Text("这里显示本机已有的技能，扫描不会改动它们。拖入技能文件夹或点“添加技能”，选择项目和工具，确认后才会安装。")
                        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    Button("在临时项目体验安装和撤销") { lab = true }.buttonStyle(.link)
                }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(
                    .blue.opacity(0.08), in: .rect(cornerRadius: 16))
            }
            if let message = model.error {
                Label(message, systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
            }
            if !model.interrupted.isEmpty {
                Button {
                    Task { await model.installer.loadHistory() }
                } label: {
                    Label(
                        "\(model.interrupted.count) 项操作未完成 · 查看进度与恢复选项",
                        systemImage: "arrow.counterclockwise.circle.fill"
                    )
                    .foregroundStyle(.orange).frame(maxWidth: .infinity, alignment: .leading).padding(10)
                    .background(.orange.opacity(0.1), in: .rect(cornerRadius: 12))
                }.buttonStyle(.plain)
            }
            if !model.notices.isEmpty {
                Button {
                    showNotices = true
                } label: {
                    Label("\(model.notices.count) 个位置未完整检查 · 查看原因", systemImage: "exclamationmark.triangle")
                        .foregroundStyle(.orange).frame(maxWidth: .infinity, alignment: .leading).padding(10)
                        .background(.orange.opacity(0.1), in: .rect(cornerRadius: 12))
                }.buttonStyle(.plain)
            }
            if case .project(let path) = model.selection {
                Label("包含项目专用和全局技能", systemImage: "folder").foregroundStyle(.secondary).font(.callout).padding(
                    .leading, 12
                ).help(path)
            }
            if rows.isEmpty {
                emptyState.frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                if !grid { columnHead }
                ScrollViewReader { reader in
                    ScrollView {
                        LazyVGrid(
                            columns: grid
                                ? [GridItem(.adaptive(minimum: 235), spacing: 12)] : [GridItem(.flexible())],
                            spacing: grid ? 12 : 3
                        ) {
                            ForEach(rows) { skill in
                                SkillCell(skill: skill, selected: skill.id == model.selectedID, grid: grid) {
                                    model.selectedID = skill.id
                                    focus = .skills
                                }.id(skill.id)
                                    .contextMenu { Button("查看来源与位置") { inspecting = skill } }
                            }
                        }.padding(1)
                    }
                    .focusable().focusEffectDisabled().focused($focus, equals: .skills)
                    .onKeyPress(.downArrow) {
                        model.move(1)
                        return .handled
                    }
                    .onKeyPress(.upArrow) {
                        model.move(-1)
                        return .handled
                    }
                    .onKeyPress(.return) {
                        inspecting = model.selected
                        return .handled
                    }
                    .onChange(of: model.selectedID) { _, id in if let id { reader.scrollTo(id) } }
                }
            }
            Divider()
            HStack {
                Text("共 \(rows.count) 项技能")
                Spacer()
                if let time = model.scanned {
                    Text("上次扫描 \(time.formatted(date:.omitted,time:.shortened))").lineLimit(1)
                }
                if model.refreshing { ProgressView().controlSize(.small) }
                Button {
                    Task { await model.refresh() }
                } label: {
                    Label("重新扫描", systemImage: "arrow.clockwise")
                }
                .buttonStyle(.plain).disabled(model.refreshing).keyboardShortcut("r").padding(.leading, 9)
            }.font(.callout).foregroundStyle(.secondary).padding(.horizontal, 12).frame(height: 26)
        }
    }
    private var columnHead: some View {
        GeometryReader { proxy in
            HStack(spacing: 6) {
                Button {
                    model.descending.toggle()
                } label: {
                    HStack(spacing: 5) {
                        Text("技能名称")
                        Image(systemName: model.descending ? "chevron.down" : "chevron.up").font(.caption2)
                    }
                }.buttonStyle(.plain).frame(maxWidth: .infinity, alignment: .leading).help("按技能名称排序")
                if proxy.size.width >= 525 { Text("使用范围").frame(width: 88, alignment: .leading) }
                Text("AI 工具").frame(width: 96, alignment: .leading)
                Text("状态").frame(width: 77, alignment: .leading)
            }.padding(.horizontal, 15).frame(maxHeight: .infinity).foregroundStyle(.secondary).font(.callout)
        }.frame(height: 30)
    }
    @ViewBuilder private var emptyState: some View {
        if model.refreshing {
            ProgressView("正在读取技能目录…")
        } else if !model.search.isEmpty {
            ContentUnavailableView {
                Label("没有找到相关技能", systemImage: "magnifyingglass")
            } description: {
                Text("试试其他名称或技能 ID。")
            } actions: {
                Button("清除搜索") { model.search = "" }
            }
        } else if !model.notices.isEmpty || model.error != nil {
            ContentUnavailableView(
                "部分目录未检查", systemImage: "folder.badge.questionmark", description: Text("请检查读取权限后重新扫描。"))
        } else if model.selection == .attention {
            ContentUnavailableView("没有需要关注的技能", systemImage: "checkmark.circle")
        } else {
            ContentUnavailableView {
                Label("这里还没有技能", systemImage: "tray")
            } description: {
                Text("拖入技能文件夹，或从公开 GitHub 仓库添加技能。")
            } actions: {
                HStack {
                    Button("添加项目") { model.pickFolder() }
                    Button("添加技能") { model.installer.start(in: model) }.buttonStyle(.glassProminent)
                }
            }
        }
    }
}
