import Foundation

/// Answers the extension's messages. It's the only part that reads the sign-in or talks to Multica.
public struct MulticaBridge: Sendable {
    private let folder: URL
    private let timeouts: MulticaAPI.Timeouts

    public init() {
        self.init(folder: Self.homeFolder.appending(path: ".multica"))
    }

    init(folder: URL, timeouts: MulticaAPI.Timeouts = .init()) {
        self.folder = folder
        self.timeouts = timeouts
    }

    /// Takes a message as Safari delivers it, and returns a reply made of property list values.
    public func reply(to message: Any?) async -> [String: Any] {
        do {
            let operation = try Operation(message: message)
            let api = try MulticaAPI(signIn: .read(from: folder), timeouts: timeouts)
            return try await ["ok": true, "value": perform(operation, with: api)]
        } catch let error as BridgeError {
            var reply: [String: Any] = [
                "ok": false, "code": error.code, "message": error.message, "delivery": error.delivery.rawValue,
            ]
            reply["status"] = error.status
            return reply
        } catch {
            return [
                "ok": false, "code": "unexpected", "delivery": BridgeError.Delivery.unknown.rawValue,
                "message": "The native part failed (\((error as NSError).domain)).",
            ]
        }
    }

    private func perform(_ operation: Operation, with api: MulticaAPI) async throws -> Any {
        switch operation {
        case .workspaces:
            return try await api.workspaces().map { ["id": $0.id, "name": $0.name] }
        case let .targets(workspace):
            async let projects = api.projects(in: workspace)
            async let agents = api.agents(in: workspace)
            return try await [
                "projects": projects.map { ["id": $0.id, "name": $0.title] },
                "agents": agents.map { ["id": $0.id, "name": $0.name] },
            ]
        case let .labels(workspace):
            return try await api.issueLabels(in: workspace).map { ["id": $0.id, "name": $0.name, "color": $0.color] }
        case let .upload(workspace, name, png):
            return try await ["attachmentId": api.upload(png, name: name, in: workspace)]
        case let .createChat(workspace, project, agent, title):
            // The link needs the workspace's slug. Reading it first means a failure leaves no empty chat behind.
            let slug = try await api.workspace(workspace).slug
            let chat = try await api.createChat(title: title, project: project, agent: agent, in: workspace)
            let link = api.signIn.app.appending(path: slug).appending(path: "chat")
                .appending(queryItems: [URLQueryItem(name: "session", value: chat)])
            return ["chatId": chat, "url": link.absoluteString]
        case let .sendMessage(workspace, chat, submission, content, attachments):
            let kept = try await api.sendMessage(
                content, attachments: attachments, submission: submission, to: chat, in: workspace
            )
            return ["attachmentIds": kept]
        }
    }

    /// The person's home folder. Inside the sandbox, `NSHomeDirectory()` is the extension's own container.
    private static var homeFolder: URL {
        guard let entry = getpwuid(getuid()), let path = entry.pointee.pw_dir else {
            return URL(filePath: NSHomeDirectory())
        }
        return URL(filePath: String(cString: path))
    }
}
