import Foundation
import Testing

@Suite struct TargetsTests {
    private let fixture = Fixture()

    private func server() async throws -> StubServer {
        try await StubServer { request in
            let isStudio = request.headers["x-workspace-id"] == ID.studio
            switch request.path {
            case "/api/workspaces":
                return .json(200, #"[{"id":"\#(ID.studio)","name":"Studio","slug":"studio"},{"id":"\#(ID.lab)","name":"Lab","slug":"lab"}]"#)
            case "/api/projects":
                let title = isStudio ? "Website" : "Prototype"
                return .json(200, #"{"projects":[{"id":"\#(ID.project)","title":"\#(title)"}],"total":1}"#)
            case "/api/agents":
                return .json(200, #"[{"id":"\#(ID.agent)","name":"\#(isStudio ? "Triager" : "Tester")"}]"#)
            default:
                return .json(404, "{}")
            }
        }
    }

    @Test func listsTheAccountsWorkspaces() async throws {
        let server = try await server()
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: ["op": "workspaces"])
        #expect(reply.text == #"{"ok":true,"value":[{"id":"\#(ID.studio)","name":"Studio"},{"id":"\#(ID.lab)","name":"Lab"}]}"#)
        #expect(server.requests.first?.headers["authorization"] == "Bearer \(token)")
    }

    @Test(arguments: [(ID.studio, "Website", "Triager"), (ID.lab, "Prototype", "Tester")])
    func listsEachWorkspacesOwnProjectsAndAgents(workspace: String, project: String, agent: String) async throws {
        let server = try await server()
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: ["op": "targets", "workspaceId": workspace])
        #expect(reply.text == #"{"ok":true,"value":{"agents":[{"id":"\#(ID.agent)","name":"\#(agent)"}],"projects":[{"id":"\#(ID.project)","name":"\#(project)"}]}}"#)
    }

    @Test func givesTheReasonWhenAListFails() async throws {
        let server = try await StubServer { request in
            request.path == "/api/agents" ? .json(500, #"{"error":"failed to list agents"}"#) : .json(200, #"{"projects":[]}"#)
        }
        try fixture.signIn(to: server.address)
        let reply = await fixture.reply(to: ["op": "targets", "workspaceId": ID.studio])
        #expect(reply.message == "Multica answered 500: failed to list agents")
    }

    @Test(arguments: ["", "<html>", "[]", #"{"projects":null}"#])
    func saysWhenAnAnswerIsNotInTheExpectedFormat(body: String) async throws {
        let server = try await StubServer { request in
            request.path == "/api/projects" ? .json(200, body) : .json(200, "[]")
        }
        try fixture.signIn(to: server.address)
        #expect(await fixture.reply(to: ["op": "targets", "workspaceId": ID.studio]).code == "unexpected_answer")
    }
}
