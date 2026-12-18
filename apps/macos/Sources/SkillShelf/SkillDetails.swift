import AppKit
import SwiftUI

struct SkillTile: View {
    let symbol: String
    let color: Color
    let size: CGFloat
    var body: some View {
        Image(systemName: symbol).symbolRenderingMode(.monochrome)
            .font(.system(size: size * 0.54, weight: .medium)).foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(
                LinearGradient(
                    colors: [color.opacity(0.67), color, color.mix(with: .indigo, by: 0.23)],
                    startPoint: .topLeading, endPoint: .bottomTrailing), in: .rect(cornerRadius: size * 0.25)
            )
            .overlay(RoundedRectangle(cornerRadius: size * 0.25).strokeBorder(.white.opacity(0.28)))
            .shadow(color: color.opacity(0.19), radius: size * 0.08, y: size * 0.05)
            .accessibilityHidden(true)
    }
}

struct AgentMark: View {
    let agent: Agent
    let size: CGFloat
    var body: some View {
        Image(systemName: agent.symbol).symbolRenderingMode(.monochrome)
            .font(.system(size: size * 0.59, weight: .bold)).foregroundStyle(agent.color)
            .overlay {
                if agent == .codex {
                    Image(systemName: "chevron.right").font(.system(size: size * 0.22, weight: .black))
                        .foregroundStyle(.white).offset(y: size * 0.04)
                }
            }
            .frame(width: size, height: size)
            .background(Color(nsColor: .controlBackgroundColor), in: .rect(cornerRadius: size * 0.26))
            .overlay(RoundedRectangle(cornerRadius: size * 0.26).strokeBorder(.primary.opacity(0.07)))
            .shadow(color: .black.opacity(0.08), radius: 1.6, y: 1)
            .accessibilityLabel(agent.rawValue)
    }
}

private struct StatusBadge: View {
    let skill: Skill
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(skill.status.color).frame(width: 7, height: 7)
            Text(skill.label).font(.system(size: 12.5, weight: .medium)).foregroundStyle(.primary)
        }.fixedSize()
    }
}

struct SkillCell: View {
    let skill: Skill
    let selected, grid: Bool
    let choose: () -> Void
    @State private var hovered = false
    var body: some View {
        Button(action: choose) {
            Group {
                if grid {
                    VStack(alignment: .leading, spacing: 14) {
                        identity
                        HStack {
                            StatusBadge(skill: skill)
                            Spacer()
                            scope
                        }
                        HStack {
                            agents
                            Spacer()
                            Text(skill.origin).font(.caption).foregroundStyle(.secondary)
                        }
                    }.padding(15)
                } else {
                    GeometryReader { proxy in
                        HStack(spacing: 6) {
                            identity
                            if proxy.size.width >= 525 { scope.frame(width: 88, alignment: .leading) }
                            agents.frame(width: 96, alignment: .leading)
                            StatusBadge(skill: skill).frame(width: 77, alignment: .leading)
                        }.padding(.horizontal, 14).frame(maxHeight: .infinity)
                    }.frame(height: 69)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
                .background(
                    selected
                        ? Color.blue.opacity(0.13)
                        : hovered
                            ? .primary.opacity(0.06)
                            : grid ? Color(nsColor: .controlBackgroundColor).opacity(0.62) : .clear,
                    in: .rect(cornerRadius: 16)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 16).strokeBorder(
                        selected ? Color.blue.opacity(0.25) : grid ? .primary.opacity(0.07) : .clear)
                )
                .overlay(alignment: .bottom) {
                    if !selected && !grid { Divider().opacity(0.6).padding(.leading, 69).padding(.trailing, 14) }
                }
                .contentShape(Rectangle())
        }.buttonStyle(.plain).focusable(false).onHover { hovered = $0 }
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
    private var identity: some View {
        HStack(spacing: 12) {
            SkillTile(symbol: skill.icon.0, color: skill.icon.1, size: 42)
            VStack(alignment: .leading, spacing: 4) {
                Text(skill.name).font(.system(size: 15, weight: .semibold))
                Text(skill.skillID).font(.system(size: 12)).foregroundStyle(.secondary)
            }.lineLimit(1).truncationMode(.middle).help(skill.skillID)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private var scope: some View {
        Text(skill.scope).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle).help(
            skill.project ?? "所有项目")
    }
    private var agents: some View {
        HStack(spacing: 5) {
            ForEach(skill.routes) { route in
                AgentMark(agent: route.tool, size: 23).opacity(route.state == .unavailable ? 0.4 : 1)
                    .help("\(route.tool.rawValue) · \(route.reason)")
            }
        }
    }
}

struct Inspector: View {
    let skill: Skill
    let library: LibraryModel
    private var managed: Receipt? { library.managed(skill) }
    let inspect: () -> Void
    private var summary: String {
        switch skill.status {
        case .conflict: return "同一名称对应多份不同的 SKILL.md。可以分别查看各工具预计读取的文件。"
        case .duplicate: return "技能说明相同，但文件位置不同。修改一份不会自动同步。"
        default: return skill.files.first?.issue ?? skill.files.first?.description ?? "暂无说明"
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("技能详情").font(.headline)
                Spacer()
                if managed != nil {
                    Label("由 SkillShelf 管理", systemImage: "checkmark.shield").font(.caption).foregroundStyle(
                        .secondary)
                } else {
                    Label("只读", systemImage: "lock").font(.caption).foregroundStyle(.secondary)
                }
            }
            ScrollView {
                VStack(spacing: 13) {
                    SkillTile(symbol: skill.icon.0, color: skill.icon.1, size: 70).padding(.top, 4)
                    VStack(spacing: 4) {
                        Text(skill.name).font(.system(size: 20, weight: .bold)).lineLimit(2)
                            .multilineTextAlignment(.center)
                        Text(skill.skillID).font(.callout).foregroundStyle(.secondary).textSelection(.enabled)
                    }
                    Text(summary).font(.callout).foregroundStyle(.secondary).lineSpacing(3).lineLimit(4)
                        .multilineTextAlignment(.center).frame(maxWidth: .infinity)
                    Divider()
                    HStack {
                        Text(skill.files.count > 1 ? "来源对比" : "共享关系").font(.headline)
                        Spacer()
                        Text("\(skill.files.count) 个来源").font(.caption).foregroundStyle(.secondary)
                    }
                    if skill.files.count == 1 && skill.files.first?.fingerprint != nil {
                        SharedMap(skill: skill)
                    } else {
                        ForEach(Array(skill.files.enumerated()), id: \.offset) { index, file in
                            HStack(spacing: 8) {
                                Image(
                                    systemName: file.fingerprint == nil
                                        ? "exclamationmark.triangle.fill" : "folder.fill"
                                ).foregroundStyle(file.fingerprint == nil ? Color.orange : Color.blue)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(file.origin).fontWeight(.medium).lineLimit(1)
                                    Text(file.fingerprint.map { String($0.prefix(10)) } ?? "待核对").font(
                                        .caption.monospaced()
                                    ).foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 0)
                                ForEach(skill.routes.filter { $0.source == index }) { route in
                                    AgentMark(agent: route.tool, size: 23).help(route.tool.rawValue)
                                }
                            }.padding(11).background(.background.opacity(0.58), in: .rect(cornerRadius: 13))
                        }
                        Text("按工具默认目录推断，未核实实际加载结果。").font(.caption).foregroundStyle(.secondary)
                    }
                    Divider()
                    info("使用范围", skill.scope)
                    info("文件来源", managed?.kind == "github" ? "GitHub" : skill.origin)
                    HStack {
                        Text("状态").foregroundStyle(.secondary)
                        Spacer()
                        StatusBadge(skill: skill)
                    }
                }.padding(.horizontal, 1)
            }.scrollIndicators(.hidden)
            if let item = managed {
                if item.kind == "github" {
                    Button {
                        library.installer.showUpdates(in: library, for: item)
                    } label: {
                        Label("检查更新…", systemImage: "arrow.down.circle").frame(maxWidth: .infinity)
                    }.buttonStyle(.glassProminent).controlSize(.large)
                }
                HStack(spacing: 8) {
                    if item.tools.contains(.codex) {
                        Button {
                            Task {
                                await library.installer.manage(
                                    item, action: item.link == nil ? "share" : "unlink", in: library)
                            }
                        } label: {
                            Label(
                                item.link == nil ? "共享给 Claude…" : "解除共享…",
                                systemImage: item.link == nil ? "link.badge.plus" : "link")
                        }.buttonStyle(.glass).help(
                            item.link == nil ? "为 Claude Code 添加共享链接" : "只解除 Claude Code 的共享链接")
                    }
                    Spacer(minLength: 0)
                    Button("移除…", role: .destructive) {
                        Task { await library.installer.manage(item, action: "remove", in: library) }
                    }.buttonStyle(.glass)
                }.controlSize(.large)
            }
            Button(action: inspect) {
                Label(
                    skill.files.count > 1 ? "比较来源与位置" : "查看来源与位置",
                    systemImage: skill.files.count > 1 ? "doc.on.doc" : "folder"
                )
                .fontWeight(.semibold).frame(maxWidth: .infinity)
            }.buttonStyle(.glass).controlSize(.large).tint(.blue)
        }.padding(20)
    }
    private func info(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title).foregroundStyle(.secondary)
            Spacer()
            Text(value).lineLimit(1).truncationMode(.middle)
        }
    }
}

private struct SharedMap: View {
    let skill: Skill
    var body: some View {
        VStack(spacing: 0) {
            Image(systemName: "folder.fill").font(.system(size: 36)).foregroundStyle(.blue.gradient)
            GeometryReader { proxy in
                let w = proxy.size.width
                let h = proxy.size.height
                ForEach(Array(skill.routes.enumerated()), id: \.offset) { i, route in
                    let x = w * (CGFloat(i) + 0.5) / CGFloat(skill.routes.count)
                    Path { path in
                        path.move(to: CGPoint(x: w / 2, y: 0))
                        path.addCurve(
                            to: CGPoint(x: x, y: h), control1: CGPoint(x: w / 2, y: h * 0.85),
                            control2: CGPoint(x: x, y: h * 0.15))
                    }.stroke(
                        .blue.opacity(0.65),
                        style: StrokeStyle(lineWidth: 1.5, dash: route.state == .expected ? [] : [3, 3]))
                }
            }.frame(height: 34)
            HStack(spacing: 0) {
                ForEach(skill.routes) { route in
                    VStack(spacing: 6) {
                        AgentMark(agent: route.tool, size: 35)
                        Text(route.tool.rawValue).font(.system(size: 11.5, weight: .medium)).lineLimit(1)
                            .minimumScaleFactor(0.75)
                    }.frame(maxWidth: .infinity).help(route.reason)
                }
            }
            Text(
                skill.routes.contains(where: { $0.state != .expected })
                    ? "虚线表示该工具是否会读取仍待确认。" : skill.routes.count > 1 ? "这些入口指向同一份技能文件。" : "发现一个工具入口。"
            )
            .font(.caption).foregroundStyle(.secondary).padding(.top, 10)
        }
    }
}

struct SourceSheet: View {
    let skill: Skill
    @Environment(\.dismiss) private var dismiss
    @State private var copied: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                SkillTile(symbol: skill.icon.0, color: skill.icon.1, size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text(skill.files.count > 1 ? "比较来源" : "来源与位置").font(.title2.bold())
                    Text(skill.aliases.joined(separator: " · ")).font(.callout).foregroundStyle(.secondary)
                        .lineLimit(2).textSelection(.enabled)
                }
                Spacer()
                StatusBadge(skill: skill)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("各工具预计读取的文件").font(.headline)
                    ForEach(skill.routes) { route in
                        HStack(spacing: 9) {
                            AgentMark(agent: route.tool, size: 24)
                            Text(route.tool.rawValue).frame(width: 95, alignment: .leading)
                            Text(route.reason).foregroundStyle(.secondary)
                            Spacer(minLength: 5)
                            Text(result(route)).fontWeight(.medium).foregroundStyle(
                                route.source == nil ? Color.orange : .blue)
                        }
                    }
                    Text("依据标准目录推断。工具设置、权限和实际会话可能改变结果。摘要仅比较 SKILL.md 的内容。")
                        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    ForEach(Array(skill.files.enumerated()), id: \.offset) { index, file in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("来源 \(index+1) · \(file.origin)").font(.headline)
                                Spacer()
                                if let digest = file.fingerprint {
                                    Text("SHA-256 · " + digest.prefix(12)).font(.caption.monospaced())
                                        .foregroundStyle(.secondary).help(digest)
                                }
                            }
                            if let issue = file.issue {
                                Label(issue, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                            }
                            if !file.name.isEmpty && file.name != skill.skillID {
                                Text(file.name).fontWeight(.medium)
                            }
                            if !file.description.isEmpty {
                                Text(file.description).font(.callout).lineSpacing(2).foregroundStyle(.secondary)
                                    .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                            }
                            Divider()
                            pathRow(
                                file.fingerprint == nil ? "预期位置" : "实际文件", file.target,
                                exists: file.fingerprint != nil)
                            ForEach(file.entries, id: \.path) { entry in
                                let title =
                                    (entry.global ? "全局" : "项目") + " · "
                                    + entry.tools.map(\.rawValue).joined(separator: "、")
                                if entry.linked {
                                    pathRow(title + " · 快捷链接", entry.path, exists: file.fingerprint != nil)
                                } else {
                                    Text(title).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                Color(nsColor: .controlBackgroundColor).opacity(0.78), in: .rect(cornerRadius: 16))
                    }
                }.padding(.horizontal, 2)
            }
            HStack {
                Text(copied == nil ? "此处只读，不会合并、覆盖或移除文件。" : "已复制完整路径。")
                    .font(.callout).foregroundStyle(.secondary)
                Spacer()
                Button("完成") { dismiss() }.keyboardShortcut(.defaultAction).buttonStyle(.glassProminent)
                    .controlSize(.large)
            }
        }.padding(24).frame(width: 610, height: 575)
    }
    private func result(_ route: Skill.Route) -> String {
        if let index = route.source { return "来源 \(index+1)" }
        switch route.state {
        case .multiple: return "可能并列"
        case .unavailable: return "未读取"
        default: return "待确认"
        }
    }
    private func pathRow(_ title: String, _ path: String, exists: Bool) -> some View {
        HStack(spacing: 7) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.callout).fontWeight(.medium)
                Text((path as NSString).abbreviatingWithTildeInPath).font(.caption.monospaced())
                    .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).textSelection(
                        .enabled)
            }
            Spacer(minLength: 6)
            Button {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(path, forType: .string)
                copied = path
            } label: {
                Image(systemName: copied == path ? "checkmark" : "doc.on.doc")
            }.help("复制完整路径").accessibilityLabel("复制完整路径")
            if exists {
                Button {
                    NSWorkspace.shared.activateFileViewerSelecting([URL(filePath: path)])
                } label: {
                    Image(systemName: "folder")
                }.help("在访达中显示").accessibilityLabel("在访达中显示")
            }
        }.buttonStyle(.borderless)
    }
}
