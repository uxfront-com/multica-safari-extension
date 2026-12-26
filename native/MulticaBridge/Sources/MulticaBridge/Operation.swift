import Foundation

/// What the extension can ask for, and nothing else.
enum Operation {
    case workspaces
    case targets(workspace: UUID)
    case labels(workspace: UUID)
    case upload(workspace: UUID, name: String, png: Data)
    case createChat(workspace: UUID, project: UUID, agent: UUID, title: String)
    case sendMessage(workspace: UUID, chat: UUID, submission: UUID, content: String, attachments: [UUID])

    /// Checks a message as Safari delivers it.
    init(message: Any?) throws {
        let fields = Fields(values: message as? [String: Any] ?? [:])
        switch fields.values["op"] as? String {
        case "workspaces":
            self = .workspaces
        case "targets":
            self = try .targets(workspace: fields.id("workspaceId"))
        case "labels":
            self = try .labels(workspace: fields.id("workspaceId"))
        case "upload":
            guard let png = try Data(base64Encoded: fields.text("pngBase64")), !png.isEmpty else {
                throw Fields.invalid("pngBase64")
            }
            self = try .upload(workspace: fields.id("workspaceId"), name: fields.text("name"), png: png)
        case "createChat":
            self = try .createChat(
                workspace: fields.id("workspaceId"),
                project: fields.id("projectId"),
                agent: fields.id("agentId"),
                title: fields.text("title")
            )
        case "sendMessage":
            guard let attachments = fields.values["attachmentIds"] as? [String] else {
                throw Fields.invalid("attachmentIds")
            }
            self = try .sendMessage(
                workspace: fields.id("workspaceId"),
                chat: fields.id("chatId"),
                submission: fields.id("submissionId"),
                content: fields.text("content"),
                attachments: attachments.map { try Fields.id($0, "attachmentIds") }
            )
        default:
            throw BridgeError(
                code: "unknown_operation",
                message: "The extension asked for something its native part doesn't do."
            )
        }
    }
}

private struct Fields {
    let values: [String: Any]

    func text(_ name: String) throws -> String {
        guard let text = values[name] as? String, !text.isEmpty else { throw Self.invalid(name) }
        return text
    }

    func id(_ name: String) throws -> UUID { try Self.id(text(name), name) }

    /// Every id Multica gives is a UUID, so nothing else can reach a request's path or headers.
    static func id(_ text: String, _ name: String) throws -> UUID {
        guard let id = UUID(uuidString: text) else { throw invalid(name) }
        return id
    }

    static func invalid(_ name: String) -> BridgeError {
        BridgeError(code: "invalid_request", message: "The extension sent no usable \(name).")
    }
}

extension UUID {
    /// The id as Multica writes it, in lower case.
    var id: String { uuidString.lowercased() }
}
