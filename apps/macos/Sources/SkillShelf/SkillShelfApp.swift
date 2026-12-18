import AppKit
import ScreenCaptureKit
import SwiftUI

@main
struct SkillShelfApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    var body: some Scene {
        Window("SkillShelf", id: "library") {
            if CommandLine.arguments.contains("--verify") {
                LabView()
            } else {
                LibraryView()
            }
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentMinSize)
        .defaultSize(width: 1250, height: 780)
        .commands { CommandGroup(replacing: .newItem) {} }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@MainActor @Observable
final class LabModel {
    let verifying = CommandLine.arguments.contains("--verify")
    private let engine: Engine
    let temp: URL
    var snapshot: Snapshot?
    var progress: String? = "正在检查测试项目…"
    var problem: String?
    var version = ""

    init() {
        let base = FileManager.default.temporaryDirectory
        temp = verifying ? base.appending(path: "SkillShelf-check-\(UUID().uuidString)") : base
        engine = Engine(temp: temp)
    }

    var installed: Bool { snapshot?.phase == .installed }
    var canUndo: Bool { installed || snapshot?.phase == .interrupted }
    var blocked: Bool { snapshot?.phase == .conflict || problem != nil }
    var title: String {
        if blocked { return "需要检查" }
        switch snapshot?.phase {
        case .installed: return "已验证共享"
        case .interrupted: return "等待恢复"
        case .ready: return "尚未安装"
        default: return "正在检查"
        }
    }

    func start() async {
        if verifying {
            do { try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: false) } catch {
                finishTest("创建测试目录失败")
                return
            }
        }
        await reload()
        if verifying { await selfTest() }
    }

    func reload() async {
        progress = "正在检查测试项目…"
        problem = nil
        defer { progress = nil }
        do {
            let info = try await engine.info()
            guard info.protocol == 1 else { throw LabFailure("内置引擎版本不兼容。") }
            version = "Node.js \(info.runtime)  ·  skills \(info.sdk)"
            let state = try await engine.list()
            if state.phase == .ready { snapshot = try await engine.preview() } else { snapshot = state }
        } catch { problem = error.localizedDescription }
    }

    func stop() async { await engine.stop() }

    func perform() async {
        guard let snapshot, progress == nil, !blocked else { return }
        problem = nil
        defer { progress = nil }
        do {
            if canUndo {
                progress = "正在核对并撤销安装…"
                _ = try await engine.undo()
                self.snapshot = try await engine.preview()
            } else if let token = snapshot.preview {
                progress = "正在安装并核对共享文件…"
                self.snapshot = try await engine.install(token)
            }
        } catch {
            self.snapshot = try? await engine.list()
            problem = error.localizedDescription
        }
    }

    private func selfTest() async {
        var failure: String?
        do {
            guard snapshot?.phase == .ready, !blocked else { throw LabFailure(problem ?? "初始化失败") }
            try await Self.captureIfRequested("ready")
            for cycle in 1...2 {
                await perform()
                guard let result = snapshot, result.phase == .installed, result.paths.count == 3 else {
                    throw LabFailure(problem ?? "安装未通过")
                }
                let paths = result.paths.map { URL(filePath: $0.file).resolvingSymlinksInPath().path }
                guard Set(paths).count == 1 else { throw LabFailure("文件路径不一致") }
                if cycle == 1 { try await Self.captureIfRequested("installed") }
                await perform()
                guard snapshot?.phase == .ready, !blocked else { throw LabFailure(problem ?? "撤销失败") }
            }
        } catch { failure = error.localizedDescription }
        await engine.stop()
        try? FileManager.default.removeItem(at: temp)
        finishTest(failure)
    }

    // Native glass is composited by the window server. Target only our own test window.
    static func captureIfRequested(_ name: String) async throws {
        guard let output = ProcessInfo.processInfo.environment["SKILLSHELF_PREVIEWS"] else { return }
        try await Task.sleep(for: .milliseconds(450))
        guard let window = NSApp.windows.first(where: { $0.isVisible && $0.title == "SkillShelf" }) else {
            throw LabFailure("无法读取样机窗口。")
        }
        let rep: NSBitmapImageRep
        do {
            let content = try await SCShareableContent.currentProcess
            guard let ownWindow = content.windows.first(where: { Int($0.windowID) == window.windowNumber })
            else { throw LabFailure("无法获取测试窗口。") }
            let filter = SCContentFilter(desktopIndependentWindow: ownWindow)
            let settings = SCStreamConfiguration()
            settings.width = Int(window.frame.width * window.backingScaleFactor)
            settings.height = Int(window.frame.height * window.backingScaleFactor)
            settings.showsCursor = false
            settings.ignoreShadowsSingleWindow = true
            let frame = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: settings)
            rep = NSBitmapImageRep(cgImage: frame)
        } catch {
            // Some test sessions have no active display stream. Render our own view only.
            guard let view = window.contentView, let image = view.bitmapImageRepForCachingDisplay(in: view.bounds)
            else { throw error }
            view.cacheDisplay(in: view.bounds, to: image)
            rep = image
        }
        guard let png = rep.representation(using: .png, properties: [:]) else { throw LabFailure("无法生成预览。") }
        try png.write(to: URL(filePath: output).appending(path: "\(name).png"), options: .atomic)
    }

    private func finishTest(_ failure: String?) {
        let text = failure.map { "FAIL \($0)" } ?? "PASS SwiftUI → JSON-RPC → \(version) · 2 cycles"
        FileHandle.standardOutput.write(Data((text + "\n").utf8))
        exit(failure == nil ? 0 : 1)
    }
}

struct LabView: View {
    @State private var model = LabModel()
    @State private var showPaths = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            HStack(spacing: 10) {
                Image(systemName: "square.3.layers.3d")
                    .font(.system(size: 21, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(
                        LinearGradient(
                            colors: [.cyan, .blue, .indigo], startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: .rect(cornerRadius: 10))
                Text("SkillShelf").font(.title2.bold())
                Text("临时项目体验").font(.caption).foregroundStyle(.secondary)
                    .padding(.horizontal, 9).padding(.vertical, 5).background(
                        .quaternary.opacity(0.6), in: .capsule)
                Spacer()
                Button {
                    Task { await model.reload() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .buttonStyle(.glass).controlSize(.large).disabled(model.progress != nil)
                .help("重新检查").accessibilityLabel("重新检查").keyboardShortcut("r")
            }
            HStack(spacing: 24) {
                VStack(alignment: .leading, spacing: 19) {
                    Label("电商运营 示例", systemImage: "folder.fill")
                        .foregroundStyle(.secondary).font(.system(size: 13, weight: .medium))
                    HStack(spacing: 15) {
                        Image(systemName: "bag.fill").font(.system(size: 32)).foregroundStyle(.white)
                            .frame(width: 66, height: 66)
                            .background(
                                LinearGradient(
                                    colors: [.pink.opacity(0.55), .pink], startPoint: .top, endPoint: .bottom),
                                in: .rect(cornerRadius: 17)
                            )
                            .shadow(color: .pink.opacity(0.16), radius: 8, y: 4)
                        VStack(alignment: .leading, spacing: 5) {
                            Text("选品助手").font(.system(size: 26, weight: .bold))
                            Text("product-research").foregroundStyle(.secondary)
                        }
                    }
                    Text("比较采购成本、运费和预计毛利，筛选适合销售的商品。")
                        .lineSpacing(4).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    Divider()
                    HStack {
                        Text("安装范围").foregroundStyle(.secondary)
                        Spacer()
                        Text("仅限临时测试项目")
                    }
                    HStack {
                        Text("技能来源").foregroundStyle(.secondary)
                        Spacer()
                        Text("应用内置示例")
                    }
                    HStack {
                        Text("文件状态").foregroundStyle(.secondary)
                        Spacer()
                        Label(
                            model.title,
                            systemImage: model.blocked
                                ? "exclamationmark.triangle.fill"
                                : model.installed ? "checkmark.circle.fill" : "circle.dashed"
                        )
                        .foregroundStyle(model.blocked ? Color.orange : model.installed ? .green : .secondary)
                    }
                }.padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)

                VStack(spacing: 12) {
                    HStack {
                        Text(model.installed ? "共享关系" : "共享预览").font(.headline)
                        Spacer()
                        Button("查看位置", systemImage: "info.circle") { showPaths = true }
                            .labelStyle(.iconOnly).buttonStyle(.plain).foregroundStyle(.secondary)
                            .help("查看测试目录与文件位置").disabled(model.snapshot == nil)
                            .popover(isPresented: $showPaths, arrowEdge: .bottom) { fileLocations }
                    }
                    Spacer(minLength: 3)
                    RelationDiagram(verified: model.installed && !model.blocked)
                    Spacer(minLength: 3)
                    Text(model.installed && !model.blocked ? "三个入口指向同一份技能文件。" : "两个工具共用目录，Claude Code 通过链接读取。")
                        .font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.padding(24).frame(maxWidth: .infinity, maxHeight: .infinity)
                    .glassEffect(.regular, in: .rect(cornerRadius: 24))
            }.frame(maxHeight: .infinity)
            Divider()
            HStack(spacing: 16) {
                if model.progress != nil { ProgressView().controlSize(.small) }
                VStack(alignment: .leading, spacing: 5) {
                    Text(model.progress ?? model.problem ?? model.snapshot?.message ?? "正在准备…")
                        .fontWeight(.medium).fixedSize(horizontal: false, vertical: true)
                    Text("仅验证文件共享，不会更改实际项目或启动 AI 工具。")
                        .font(.callout).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
                if model.blocked {
                    Button("重新检查") { Task { await model.reload() } }.buttonStyle(.glassProminent)
                } else {
                    Button {
                        Task { await model.perform() }
                    } label: {
                        Label(
                            model.canUndo ? "撤销安装" : "安装示例技能",
                            systemImage: model.canUndo ? "arrow.uturn.backward" : "arrow.down.circle"
                        )
                        .fontWeight(.semibold).padding(.horizontal, 4)
                    }.buttonStyle(.glassProminent).disabled(model.progress != nil || model.snapshot == nil)
                }
            }.controlSize(.extraLarge)
        }
        .padding(.horizontal, 32).padding(.bottom, 28).padding(.top, 16)
        .frame(minWidth: 820, minHeight: 520)
        .background {
            LinearGradient(
                colors: [.cyan.opacity(0.10), .clear, .indigo.opacity(0.11)], startPoint: .topLeading,
                endPoint: .bottomTrailing
            ).ignoresSafeArea()
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: model.snapshot?.phase)
        .task { await model.start() }
        .onDisappear { Task { await model.stop() } }
    }

    @ViewBuilder private var fileLocations: some View {
        if let state = model.snapshot {
            VStack(alignment: .leading, spacing: 12) {
                Text("临时测试项目").font(.headline)
                Text(state.project).font(.caption.monospaced()).textSelection(.enabled)
                if !state.paths.isEmpty {
                    Divider()
                    Text("OpenCode 和 Codex").bold()
                    Text(".agents/skills/product-research/SKILL.md").font(.caption.monospaced())
                    Text("Claude Code · 共享链接").bold()
                    Text(".claude/skills/product-research/SKILL.md").font(.caption.monospaced())
                }
                Text(model.version).font(.caption).foregroundStyle(.secondary)
                Button("在访达中显示") {
                    let path = model.installed ? state.paths.first?.file ?? state.project : state.project
                    NSWorkspace.shared.activateFileViewerSelecting([URL(filePath: path)])
                }.buttonStyle(.glass)
            }.frame(width: 330, alignment: .leading).padding(20)
        }
    }
}

struct RelationDiagram: View {
    let verified: Bool
    var body: some View {
        VStack(spacing: 0) {
            Image(systemName: "folder.fill").font(.system(size: 50)).foregroundStyle(.blue.gradient)
                .shadow(color: .blue.opacity(0.2), radius: 6, y: 3)
            GeometryReader { proxy in
                let w = proxy.size.width
                let h = proxy.size.height
                Path { path in
                    path.move(to: CGPoint(x: w / 2, y: 0))
                    path.addLine(to: CGPoint(x: w / 2, y: h))
                    for x in [w / 6, 5 * w / 6] {
                        path.move(to: CGPoint(x: w / 2, y: 0))
                        path.addCurve(
                            to: CGPoint(x: x, y: h), control1: CGPoint(x: w / 2, y: h * 0.85),
                            control2: CGPoint(x: x, y: h * 0.15))
                    }
                }.stroke(
                    .blue.opacity(verified ? 0.85 : 0.48),
                    style: StrokeStyle(lineWidth: 1.6, dash: verified ? [] : [4, 4]))
            }.frame(height: 48)
            HStack(spacing: 0) {
                node("OpenCode", "square.inset.filled", .primary)
                node("Codex", "cloud.fill", .blue)
                node("Claude Code", "rays", .orange)
            }
        }.accessibilityElement(children: .combine)
    }
    private func node(_ name: String, _ icon: String, _ color: Color) -> some View {
        VStack(spacing: 8) {
            Image(systemName: icon).symbolRenderingMode(.monochrome).font(.system(size: 23)).foregroundStyle(color)
                .overlay {
                    if name == "Codex" {
                        Image(systemName: "chevron.right").font(.system(size: 8, weight: .heavy)).foregroundStyle(
                            .white
                        ).offset(y: 2)
                    }
                }
                .frame(width: 48, height: 48)
                .background(.background, in: .rect(cornerRadius: 14))
                .shadow(color: .black.opacity(0.08), radius: 4, y: 2)
                .overlay(alignment: .bottomTrailing) {
                    if verified {
                        Image(systemName: "checkmark.circle.fill").symbolRenderingMode(.palette).foregroundStyle(
                            .white, .green)
                    }
                }
            Text(name).font(.system(size: 12, weight: .medium)).lineLimit(1).minimumScaleFactor(0.85)
        }.frame(maxWidth: .infinity)
    }
}
