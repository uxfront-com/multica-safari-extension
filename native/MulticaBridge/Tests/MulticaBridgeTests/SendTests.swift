import Foundation
import Testing
@testable import MulticaBridge

@Suite struct SendTests {
    private let fixture = Fixture()
    private let png = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])

    private var upload: [String: Any] {
        ["op": "upload", "workspaceId": ID.studio, "name": "remark-1.png", "pngBase64": png.base64EncodedString()]
    }

    private let createChat: [String: Any] = [
        "op": "createChat", "workspaceId": ID.studio, "projectId": ID.project, "agentId": ID.agent, "title": "Review",
    ]

    private let sendMessage: [String: Any] = [
        "op": "sendMessage", "workspaceId": ID.studio, "chatId": ID.chat, "submissionId": ID.submission,
        "content": "Two remarks", "attachmentIds": [ID.image],
    ]

    @Test func sendsTheImageTheTargetAndOneMessage() async throws {
        let server = try await StubServer { request in
            switch request.path {
            case "/api/upload-file": .json(200, #"{"id":"\#(ID.image)"}"#)
            case "/api/workspaces/\(ID.studio)": .json(200, #"{"id":"\#(ID.studio)","name":"Studio","slug":"studio"}"#)
            case "/api/chat/sessions": .json(201, #"{"id":"\#(ID.chat)"}"#)
            default: .json(201, #"{"message_id":"\#(ID.submission)","attachment_ids":["\#(ID.image)"]}"#)
            }
        }
        try fixture.signIn(to: server.address)

        #expect(await fixture.reply(to: upload).value["attachmentId"] as? String == ID.image)
        let chat = await fixture.reply(to: createChat).value
        #expect(chat["chatId"] as? String == ID.chat)
        #expect(chat["url"] as? String == "https://app.example/studio/chat?session=\(ID.chat)")
        #expect(await fixture.reply(to: sendMessage).value["attachmentIds"] as? [String] == [ID.image])

        let posts = server.requests.filter { $0.method == "POST" }
        #expect(posts.map(\.path) == ["/api/upload-file", "/api/chat/sessions", "/api/chat/sessions/\(ID.chat)/messages"])
        #expect(posts.allSatisfy { $0.headers["x-workspace-id"] == ID.studio && $0.headers["authorization"] == "Bearer \(token)" })
        #expect(posts[0].body.range(of: Data("name=\"file\"; filename=\"remark-1.png\"".utf8)) != nil)
        #expect(posts[0].body.range(of: png) != nil)
        #expect(posts[1].json as? [String: String] == ["title": "Review", "project_id": ID.project, "agent_id": ID.agent])
        #expect(posts[2].json["content"] as? String == "Two remarks")
        #expect(posts[2].json["submission_id"] as? String == ID.submission)
        #expect(posts[2].json["attachment_ids"] as? [String] == [ID.image])
    }

    @Test(arguments: [400, 401, 403, 404, 409])
    func reportsARefusalWhenMulticaAnswers4xx(status: Int) async throws {
        let server = try await StubServer { _ in .json(status, #"{"error":"chat agent is archived"}"#) }
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: sendMessage)
        #expect(reply.delivery == "refused")
        #expect(reply.status == status)
        #expect(reply.code == (status == 401 ? "not_signed_in" : "server_refused"))
    }

    @Test func reportsARefusalWhenTheConnectionNeverOpened() async throws {
        let server = try await StubServer { _ in .drop }
        server.stop()
        try await Task.sleep(for: .milliseconds(50))
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: sendMessage)
        #expect(reply.code == "server_unreachable")
        #expect(reply.delivery == "refused")
    }

    @Test func reportsAnUnknownDeliveryWhenTheAnswerIsLost() async throws {
        let server = try await StubServer { _ in .drop }
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: sendMessage)
        #expect(reply.code == "answer_lost")
        #expect(reply.delivery == "unknown")
        #expect(server.requests.count >= 1)
    }

    /// The other limit is far longer in each case, so the call ends early only if it uses its own.
    @Test(arguments: [
        ("sendMessage", MulticaAPI.Timeouts(call: 0.3, upload: 30)),
        ("upload", MulticaAPI.Timeouts(call: 30, upload: 0.3)),
    ])
    func givesUpWhenTheAnswerTakesTooLong(op: String, timeouts: MulticaAPI.Timeouts) async throws {
        let server = try await StubServer { _ in .silence }
        try fixture.signIn(to: server.address)
        let start = ContinuousClock.now
        let reply = await fixture.reply(to: op == "upload" ? upload : sendMessage, timeouts: timeouts)
        #expect(ContinuousClock.now - start < .seconds(10))
        #expect(reply.code == "answer_lost")
        #expect(reply.delivery == "unknown")
    }

    @Test func waits15SecondsForACallAnd60ForAnUpload() {
        let timeouts = MulticaAPI.Timeouts()
        #expect(timeouts.call == 15)
        #expect(timeouts.upload == 60)
    }

    @Test func reportsOnlyTheAttachmentsMulticaKept() async throws {
        let server = try await StubServer { _ in .json(201, #"{"message_id":"x","attachment_ids":[]}"#) }
        try fixture.signIn(to: server.address)
        #expect(await fixture.reply(to: sendMessage).value["attachmentIds"] as? [String] == [])
    }

    @Test func reportsARefusalWhenTheServerCannotBeFound() async throws {
        try fixture.signIn(to: "https://multica.invalid")
        let reply = await fixture.reply(to: sendMessage)
        #expect(reply.code == "server_unreachable")
        #expect(reply.delivery == "refused")
    }

    @Test(arguments: [500, 502, 503])
    func reportsAnUnknownDeliveryWhenMulticaFails(status: Int) async throws {
        let server = try await StubServer { _ in .json(status, "<html>") }
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: sendMessage)
        #expect(reply.delivery == "unknown")
        #expect(reply.message == "Multica answered \(status).")
    }

    @Test func refusesAnUploadMulticaDidNotRecord() async throws {
        let server = try await StubServer { _ in .json(200, #"{"id":"","url":"x"}"#) }
        try fixture.signIn(to: server.address)
        #expect(await fixture.reply(to: upload).code == "unexpected_answer")
    }

    @Test func createsNoChatWhenTheWorkspaceCannotBeRead() async throws {
        let server = try await StubServer { _ in .json(403, "{}") }
        try fixture.signIn(to: server.address)
        #expect(await fixture.reply(to: createChat).status == 403)
        #expect(server.requests.map(\.method) == ["GET"])
    }

    @Test func sendsAScreenshotOfSeveralMegabytes() async throws {
        let server = try await StubServer { _ in .json(200, #"{"id":"\#(ID.image)"}"#) }
        try fixture.signIn(to: server.address)
        var large = upload
        large["pngBase64"] = Data(repeating: 7, count: 12 << 20).base64EncodedString()
        #expect(await fixture.reply(to: large).isOK)
        #expect(server.requests.first!.body.count > 12 << 20)
    }
}
