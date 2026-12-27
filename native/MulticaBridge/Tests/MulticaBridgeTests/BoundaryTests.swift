import Foundation
import Testing
@testable import MulticaBridge

@Suite struct BoundaryTests {
    private let fixture = Fixture()

    private let operations: [[String: Any]] = [
        ["op": "workspaces"],
        ["op": "targets", "workspaceId": ID.studio],
        ["op": "labels", "workspaceId": ID.studio],
        ["op": "upload", "workspaceId": ID.studio, "name": "a.png", "pngBase64": "AAAA"],
        ["op": "createChat", "workspaceId": ID.studio, "projectId": ID.project, "agentId": ID.agent, "title": "Review"],
        ["op": "sendMessage", "workspaceId": ID.studio, "chatId": ID.chat, "submissionId": ID.submission, "content": "x", "attachmentIds": [String]()],
    ]

    @Test(arguments: [200, 401, 403, 500])
    func noReplyHoldsTheToken(status: Int) async throws {
        // A server that repeats the token in its error is the worst case.
        let server = try await StubServer { request in
            .json(status, #"{"error":"bad header: \#(request.headers["authorization"] ?? "")","id":"x","message_id":"x","projects":[],"labels":[]}"#)
        }
        try fixture.signIn(to: server.address)
        for operation in operations {
            #expect(await !fixture.reply(to: operation).text.contains(token))
        }
        #expect(!server.requests.isEmpty)
    }

    @Test func aBrokenProfileDoesNotLeakTheToken() async throws {
        try fixture.signIn(to: "https://multica.example", config: #"{"token":["\#(token)"]}"#)
        let reply = await fixture.reply(to: ["op": "workspaces"])
        #expect(reply.code == "config_invalid")
        #expect(!reply.text.contains(token))
    }

    @Test func refusesAnUnknownOperation() async throws {
        let server = try await StubServer { _ in .json(200, "[]") }
        try fixture.signIn(to: server.address)
        let messages: [Any?] = [nil, "workspaces", [String: Any](), ["op": "readToken"], ["op": "checkSignIn"], ["op": 1], [["op": "workspaces"]]]
        for message in messages {
            #expect(await fixture.reply(to: message).code == "unknown_operation")
        }
        #expect(server.requests.isEmpty)
    }

    @Test(arguments: ["", "../../api/tokens", "1", "\(ID.chat)/../x", "\(ID.chat)\r\nX-Evil: 1"])
    func refusesAnIdThatIsNotAUUID(id: String) async throws {
        let server = try await StubServer { _ in .json(200, "[]") }
        try fixture.signIn(to: server.address)
        for operation in operations {
            for field in operation.keys where field.hasSuffix("Id") {
                var message = operation
                message[field] = id
                #expect(await fixture.reply(to: message).code == "invalid_request")
            }
        }
        #expect(server.requests.isEmpty)
    }

    @Test func refusesAnImageThatIsNotBase64() async throws {
        try fixture.signIn(to: "https://multica.example")
        for image in ["", "not base64!", 1] as [Any] {
            let message: [String: Any] = ["op": "upload", "workspaceId": ID.studio, "name": "a.png", "pngBase64": image]
            #expect(await fixture.reply(to: message).code == "invalid_request")
        }
    }

    @Test func aFileNameCannotAddAHeader() async throws {
        let server = try await StubServer { _ in .json(200, #"{"id":"x"}"#) }
        try fixture.signIn(to: server.address)
        _ = await fixture.reply(to: ["op": "upload", "workspaceId": ID.studio, "name": "a\"\r\nX-Evil: 1.png", "pngBase64": "AAAA"])
        let body = String(decoding: try #require(server.requests.first).body, as: UTF8.self)
        #expect(body.contains("filename=\"aX-Evil: 1.png\"\r\n"))
    }

    @Test func neverFollowsARedirectWithTheToken() async throws {
        let elsewhere = try await StubServer { _ in .json(200, "[]") }
        let address = elsewhere.address
        let server = try await StubServer { _ in .redirect(to: address) }
        try fixture.signIn(to: server.address)
        #expect(await fixture.reply(to: ["op": "workspaces"]).status == 307)
        #expect(elsewhere.requests.isEmpty)
    }
}
