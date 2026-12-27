import Foundation

/// Every call to Multica's server, with its answer checked.
struct MulticaAPI {
    struct Timeouts {
        var call: TimeInterval = 15
        var upload: TimeInterval = 60
    }

    let signIn: SavedSignIn
    let timeouts: Timeouts

    func workspaces() async throws -> [Workspace] {
        try await get("api/workspaces")
    }

    func workspace(_ workspace: UUID) async throws -> Workspace {
        try await get("api/workspaces/\(workspace.id)")
    }

    func projects(in workspace: UUID) async throws -> [Project] {
        let list: ProjectList = try await get("api/projects", in: workspace)
        return list.projects
    }

    func agents(in workspace: UUID) async throws -> [Agent] {
        try await get("api/agents", in: workspace)
    }

    /// The labels made for issues. Multica also has some for agents and skills.
    func issueLabels(in workspace: UUID) async throws -> [Label] {
        let list: LabelList = try await get("api/labels", in: workspace)
        return list.labels.filter { $0.resourceType == "issue" }
    }

    func upload(_ png: Data, name: String, in workspace: UUID) async throws -> String {
        let boundary = "multica-review-\(UUID().uuidString)"
        // A quote or a line break would end the header's value early.
        let safeName = name.components(separatedBy: CharacterSet(charactersIn: "\"\\").union(.newlines)).joined()
        let head = "--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(safeName)\"\r\nContent-Type: image/png\r\n\r\n"
        let attachment: Created = try await post(
            "api/upload-file",
            body: Data(head.utf8) + png + Data("\r\n--\(boundary)--\r\n".utf8),
            type: "multipart/form-data; boundary=\(boundary)",
            in: workspace,
            timeout: timeouts.upload
        )
        // Multica answers 200 with an empty id when it stored the file but couldn't record it.
        guard !attachment.id.isEmpty else { throw Self.unexpectedAnswer(status: 200) }
        return attachment.id
    }

    func createChat(title: String, project: UUID, agent: UUID, in workspace: UUID) async throws -> String {
        let chat: Created = try await post(
            "api/chat/sessions",
            json: ["title": title, "project_id": project.id, "agent_id": agent.id],
            in: workspace
        )
        return chat.id
    }

    /// Returns the ids of the attachments Multica put on the message.
    func sendMessage(_ content: String, attachments: [UUID], submission: UUID, to chat: UUID, in workspace: UUID) async throws -> [String] {
        let message: SentMessage = try await post(
            "api/chat/sessions/\(chat.id)/messages",
            json: ["submission_id": submission.id, "content": content, "attachment_ids": attachments.map(\.id)],
            in: workspace
        )
        return message.attachmentIDs ?? []
    }

    struct Workspace: Decodable {
        let id: String
        let name: String
        let slug: String
    }

    struct Project: Decodable {
        let id: String
        let title: String
    }

    struct Agent: Decodable {
        let id: String
        let name: String
    }

    struct Label: Decodable {
        let id: String
        let name: String
        let color: String
        let resourceType: String

        enum CodingKeys: String, CodingKey {
            case id, name, color
            case resourceType = "resource_type"
        }
    }

    private struct LabelList: Decodable { let labels: [Label] }
    private struct ProjectList: Decodable { let projects: [Project] }
    private struct Created: Decodable { let id: String }
    private struct Refusal: Decodable { let error: String }

    private struct SentMessage: Decodable {
        let messageID: String
        let attachmentIDs: [String]?

        enum CodingKeys: String, CodingKey {
            case messageID = "message_id"
            case attachmentIDs = "attachment_ids"
        }
    }

    // MARK: Requests

    private func get<T: Decodable>(_ path: String, in workspace: UUID? = nil) async throws -> T {
        try await answer(to: request(path, in: workspace), timeout: timeouts.call)
    }

    private func post<T: Decodable>(_ path: String, json: [String: Any], in workspace: UUID) async throws -> T {
        let body = try JSONSerialization.data(withJSONObject: json)
        return try await post(path, body: body, type: "application/json", in: workspace, timeout: timeouts.call)
    }

    private func post<T: Decodable>(
        _ path: String, body: Data, type: String, in workspace: UUID, timeout: TimeInterval
    ) async throws -> T {
        var request = request(path, in: workspace)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue(type, forHTTPHeaderField: "Content-Type")
        return try await answer(to: request, timeout: timeout)
    }

    private func request(_ path: String, in workspace: UUID?) -> URLRequest {
        var request = URLRequest(url: signIn.server.appending(path: path))
        request.setValue("Bearer \(signIn.token)", forHTTPHeaderField: "Authorization")
        request.setValue(workspace?.id, forHTTPHeaderField: "X-Workspace-ID")
        return request
    }

    private func answer<T: Decodable>(to request: URLRequest, timeout: TimeInterval) async throws -> T {
        let configuration = URLSessionConfiguration.ephemeral
        // The request's own timeout restarts with each byte, and this one covers the whole call.
        configuration.timeoutIntervalForResource = timeout
        // A session of its own gives each call a new connection, so a failure to open one means nothing was sent.
        let session = URLSession(configuration: configuration, delegate: RedirectRefusal(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw Self.connectionError(error)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200 ..< 300).contains(status) else { throw refusal(status: status, body: data) }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw Self.unexpectedAnswer(status: status)
        }
    }

    // MARK: Errors

    /// The failures that happen before a connection opens, so before Multica can have received anything.
    private static let neverOpened: Set<URLError.Code> = [
        .badURL, .unsupportedURL, .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost, .notConnectedToInternet,
        .appTransportSecurityRequiresSecureConnection, .secureConnectionFailed, .serverCertificateUntrusted,
        .serverCertificateHasBadDate, .serverCertificateNotYetValid, .serverCertificateHasUnknownRoot,
    ]

    private static func connectionError(_ error: Error) -> BridgeError {
        let cause = error as NSError
        let opened = !((error as? URLError).map { neverOpened.contains($0.code) } ?? false)
        return BridgeError(
            code: opened ? "answer_lost" : "server_unreachable",
            message: opened
                ? "Multica didn't answer in time, or the connection dropped (\(cause.domain) \(cause.code))."
                : "Multica can't be reached (\(cause.domain) \(cause.code)).",
            delivery: opened ? .unknown : .refused
        )
    }

    private func refusal(status: Int, body: Data) -> BridgeError {
        if status == 401 {
            return BridgeError(
                code: SavedSignIn.notSignedIn.code,
                message: "Multica no longer accepts this Mac's sign-in. Sign in to the Multica app again.",
                status: status
            )
        }
        let reason = (try? JSONDecoder().decode(Refusal.self, from: body))?.error
            .replacingOccurrences(of: signIn.token, with: "…")
        return BridgeError(
            code: (400 ..< 500).contains(status) ? "server_refused" : "server_failed",
            message: "Multica answered \(status)" + (reason.map { ": \($0)" } ?? "."),
            delivery: (400 ..< 500).contains(status) ? .refused : .unknown,
            status: status
        )
    }

    private static func unexpectedAnswer(status: Int) -> BridgeError {
        BridgeError(
            code: "unexpected_answer",
            message: "Multica's answer isn't in the expected format. It may have been updated.",
            delivery: .unknown,
            status: status
        )
    }
}

/// Follows no redirect, since one could carry the token to another server.
private final class RedirectRefusal: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _: URLSession, task _: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse, newRequest _: URLRequest
    ) async -> URLRequest? { nil }
}
