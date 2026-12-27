import Foundation
import Testing

@Suite struct LabelsTests {
    private let fixture = Fixture()

    private func reply(to answer: StubServer.Answer) async throws -> (Reply, StubServer) {
        let server = try await StubServer { _ in answer }
        try fixture.signIn(to: server.address)
        return await (fixture.reply(to: ["op": "labels", "workspaceId": ID.studio]), server)
    }

    private func label(_ id: String, _ name: String, _ type: String) -> String {
        ##"{"id":"\##(id)","name":"\##(name)","color":"#16a34a","description":"","resource_type":"\##(type)","usage_count":3}"##
    }

    @Test func listsTheWorkspacesIssueLabelsAndNoOthers() async throws {
        let labels = [label("a", "bug", "issue"), label("b", "writing", "skill"), label("c", "automerge", "issue"), label("d", "fast", "agent")]
        let (reply, server) = try await reply(to: .json(200, #"{"labels":[\#(labels.joined(separator: ","))],"total":4}"#))
        #expect(reply.text == ##"{"ok":true,"value":[{"color":"#16a34a","id":"a","name":"bug"},{"color":"#16a34a","id":"c","name":"automerge"}]}"##)
        let request = try #require(server.requests.first)
        #expect(server.requests.count == 1)
        #expect(request.method == "GET")
        #expect(request.path == "/api/labels")
        #expect(request.headers["x-workspace-id"] == ID.studio)
        #expect(request.headers["authorization"] == "Bearer \(token)")
    }

    @Test func aWorkspaceCanHaveNone() async throws {
        let (reply, _) = try await reply(to: .json(200, #"{"labels":[],"total":0}"#))
        #expect(reply.text == #"{"ok":true,"value":[]}"#)
    }

    @Test func givesTheReasonWhenTheListFails() async throws {
        let (reply, _) = try await reply(to: .json(403, #"{"error":"not a member"}"#))
        #expect(reply.message == "Multica answered 403: not a member")
        #expect(reply.status == 403)
    }

    /// A label of an unknown type could be a skill's, so it isn't guessed.
    @Test(arguments: ["", "[]", #"{"labels":null}"#, ##"{"labels":[{"id":"a","name":"bug","color":"#16a34a"}]}"##])
    func saysWhenTheAnswerIsNotInTheExpectedFormat(body: String) async throws {
        let (reply, _) = try await reply(to: .json(200, body))
        #expect(reply.code == "unexpected_answer")
    }
}
