import Foundation

struct EngineInfo: Decodable, Sendable {
    let `protocol`: Int
    let runtime: String
    let sdk: String
}

struct Snapshot: Decodable, Sendable {
    enum Phase: String, Decodable, Sendable { case ready, installed, interrupted, conflict }
    struct Route: Decodable, Identifiable, Sendable {
        let name: String
        let file: String
        let linked: Bool
        var id: String { name }
    }
    let phase: Phase
    let project: String
    let message: String
    let preview: String?
    let paths: [Route]
}

struct LabFailure: LocalizedError, Decodable, Sendable {
    let message: String
    var errorDescription: String? { message }
    init(_ message: String) { self.message = message }
}

private struct Envelope<T: Decodable>: Decodable {
    let jsonrpc: String
    let id: Int
    let result: T?
    let error: LabFailure?
}

struct Request: Encodable {
    let jsonrpc = "2.0"
    let id: Int
    let method: String
    struct Params: Encodable, Sendable {
        var preview: String? = nil
        var projects: [String]? = nil
        var kind: String? = nil
        var location: String? = nil
        var name: String? = nil
        var rename: String? = nil
        var scope: String? = nil
        var project: String? = nil
        var pair: Bool? = nil
        var claude: Bool? = nil
        var ticket: String? = nil
        var includeSensitive: Bool? = nil
        var operation: String? = nil
        var action: String? = nil
        var digest: String? = nil
    }
    let params: Params
}

// One serial queue owns the pipe handles. Blocking I/O never occupies the UI thread.
final class Engine: @unchecked Sendable {
    private let queue = DispatchQueue(label: "SkillShelf.engine", qos: .userInitiated)
    private let temp: URL
    private let libraryHome: URL?
    private let installer: Bool
    private var child: Process?
    private var input: FileHandle?
    private var output: FileHandle?
    private var sequence = 0

    init(temp: URL = FileManager.default.temporaryDirectory, libraryHome: URL? = nil, installer: Bool = false) {
        self.temp = temp
        self.libraryHome = libraryHome
        self.installer = installer
    }

    private func start() throws {
        guard let resources = Bundle.main.resourceURL else { throw LabFailure("无法找到应用资源。") }
        let process = Process()
        process.executableURL = Bundle.main.bundleURL.appending(path: "Contents/Helpers/node")
        let entry = resources.appending(path: "engine/core/main.js").path
        process.arguments = [entry]
        process.currentDirectoryURL = temp
        var environment = ["TMPDIR": temp.path, "HOME": temp.path, "PATH": "", "LANG": "zh_CN.UTF-8"]
        if let libraryHome {
            // Only the dedicated installer receives write access. Neither process can spawn child tools.
            if installer {
                process.arguments = [
                    "--permission", "--allow-fs-read=*", "--allow-fs-write=*",
                    resources.appending(path: "engine/core/install/rpc.js").path,
                ]
            } else {
                process.arguments = ["--permission", "--allow-fs-read=*", entry, "--library"]
            }
            environment["HOME"] = libraryHome.path
            for key in ["XDG_CONFIG_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME"] {
                environment[key] = ProcessInfo.processInfo.environment[key]
            }
        }
        process.environment = environment
        let requests = Pipe()
        let replies = Pipe()
        process.standardInput = requests
        process.standardOutput = replies
        process.standardError = FileHandle.nullDevice
        try process.run()
        child = process
        input = requests.fileHandleForWriting
        output = replies.fileHandleForReading
    }

    private func disconnect() {
        try? input?.close()
        try? output?.close()
        if let child, child.isRunning { child.terminate() }
        input = nil
        output = nil
        child = nil
    }

    private func exchange(_ method: String, _ params: Request.Params) throws -> Data {
        if child?.isRunning != true {
            disconnect()
            try start()
        }
        guard let child, let input, let output else { throw LabFailure("无法启动内置引擎。") }
        sequence += 1
        let request = Request(id: sequence, method: method, params: params)
        var payload = try JSONEncoder().encode(request)
        payload.append(10)
        let timeout = DispatchWorkItem { if child.isRunning { child.terminate() } }
        DispatchQueue.global().asyncAfter(deadline: .now() + (installer ? 80 : 20), execute: timeout)
        defer { timeout.cancel() }
        try input.write(contentsOf: payload)
        var line = Data()
        while line.count < 32 * 1024 * 1024 {
            let chunk = output.availableData
            guard !chunk.isEmpty else { break }
            line.append(chunk)
            if line.last == 10 { return line }
        }
        throw LabFailure(installer ? "安装引擎连接中断，请先查看操作记录，再重新读取来源。" : "引擎连接已中断，请重新扫描。")
    }

    func request<T: Decodable & Sendable>(_ method: String, params: Request.Params = .init()) async throws
        -> T
    {
        try await withCheckedThrowingContinuation { continuation in
            queue.async { [self] in
                do {
                    let data = try exchange(method, params)
                    let response = try JSONDecoder().decode(Envelope<T>.self, from: data)
                    guard response.id == sequence, response.jsonrpc == "2.0" else {
                        throw LabFailure("引擎响应与请求不符。")
                    }
                    if let error = response.error {
                        continuation.resume(throwing: error)
                        return
                    }
                    guard let result = response.result else { throw LabFailure("引擎没有返回结果。") }
                    continuation.resume(returning: result)
                } catch {
                    disconnect()
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    func library(projects: [String]) async throws -> Library {
        try await request("library.scan", params: .init(projects: projects))
    }
    func info() async throws -> EngineInfo { try await request("engine.info") }
    func list() async throws -> Snapshot { try await request("skills.list") }
    func preview() async throws -> Snapshot { try await request("install.preview") }
    func install(_ ticket: String) async throws -> Snapshot {
        try await request("install.apply", params: .init(preview: ticket))
    }
    func undo() async throws -> Snapshot { try await request("operations.undo") }
    func stop() async {
        await withCheckedContinuation { continuation in
            queue.async { [self] in
                disconnect()
                continuation.resume()
            }
        }
    }
}
