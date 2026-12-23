import Foundation
import Testing
@testable import MulticaBridge

private let token = "mul_not-a-real-token"

@Suite(.serialized) final class SignInTests {
    private let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)

    deinit { try? FileManager.default.removeItem(at: folder) }

    @Test func findsTheSignInAndCallsThePublicConfigWithoutTheToken() async throws {
        try signIn()
        StubServer.answer = { _ in .success(200) }
        #expect(await reply() == #"{"ok":true}"#)
        #expect(StubServer.requests.map(\.url?.absoluteString) == ["https://multica.example:8080/api/config"])
        #expect(StubServer.requests.first?.value(forHTTPHeaderField: "Authorization") == nil)
    }

    @Test func saysToSignInWithoutTheAppsFiles() async {
        #expect(await reply().contains("not_signed_in"))
    }

    @Test(arguments: [#"{}"#, #"{"token":""}"#, #"{"token":null}"#])
    func saysToSignInWithoutAToken(config: String) async throws {
        try signIn(config: config)
        #expect(await reply().contains("not_signed_in"))
        #expect(StubServer.requests.isEmpty)
    }

    @Test func neverFallsBackToTheDefaultProfile() async throws {
        try write(#"{"apiUrl":"https://multica.example:8080"}"#, to: "desktop.json")
        try write(#"{"token":"\#(token)"}"#, to: "config.json")
        #expect(await reply().contains("not_signed_in"))
    }

    @Test(arguments: ["", "[]", "{", #"{"apiUrl":""}"#, #"{"apiUrl":"file:///etc"}"#, #"{"apiUrl":"https://"}"#])
    func refusesABrokenDesktopFile(contents: String) async throws {
        try write(contents, to: "desktop.json")
        #expect(await reply().contains("config_invalid"))
        #expect(StubServer.requests.isEmpty)
    }

    @Test func namesTheCauseWhenAFileCannotBeRead() async throws {
        try signIn()
        let file = folder.appending(path: "desktop.json")
        try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: file.path())
        #expect(await reply().contains("NSCocoaErrorDomain 257"))
    }

    @Test func givesTheReasonWhenTheServerFails() async throws {
        try signIn()
        StubServer.answer = { _ in .success(503) }
        #expect(await reply().contains("Multica answered 503"))
        StubServer.answer = { _ in .failure(URLError(.cannotConnectToHost)) }
        #expect(await reply().contains("server_unreachable"))
    }

    @Test func refusesAnyOtherMessage() async throws {
        try signIn()
        for message: Any? in [nil, "checkSignIn", [String: Any](), ["op": "readToken"], ["op": 1]] {
            #expect(await reply(to: message).contains("unknown_operation"))
        }
    }

    @Test func noReplyHoldsTheTokenOrTheServer() async throws {
        for config in [#"{"token":"\#(token)"}"#, #"{"token":["\#(token)"]}"#] {
            try signIn(config: config)
            for answer: Result<Int, URLError> in [.success(200), .success(401), .failure(URLError(.timedOut))] {
                StubServer.answer = { _ in answer }
                let reply = await reply()
                #expect(!reply.contains(token) && !reply.contains("multica.example"))
            }
        }
    }

    @Test(arguments: [
        ("https://multica.example", "desktop-multica.example"),
        ("https://multica.example:443/", "desktop-multica.example"),
        ("https://Multica.Example:8080", "desktop-multica.example-8080"),
        ("http://localhost:80", "desktop-localhost"),
    ])
    func namesTheProfileAsTheMulticaAppDoes(address: String, profile: String) throws {
        #expect(SavedSignIn.profileName(for: try #require(URL(string: address))) == profile)
    }

    private func signIn(config: String = #"{"token":"\#(token)"}"#) throws {
        try write(#"{"apiUrl":"https://multica.example:8080"}"#, to: "desktop.json")
        try write(config, to: "profiles/desktop-multica.example-8080/config.json")
    }

    private func write(_ contents: String, to path: String) throws {
        let file = folder.appending(path: path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: file)
    }

    /// The reply as the JSON Safari would hand to the extension.
    private func reply(to message: Any? = ["op": "checkSignIn"]) async -> String {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubServer.self]
        StubServer.requests = []
        let bridge = MulticaBridge(folder: folder, session: URLSession(configuration: configuration))
        let reply = await bridge.reply(to: message)
        let data = try? JSONSerialization.data(withJSONObject: reply, options: .sortedKeys)
        return String(decoding: data ?? Data(), as: UTF8.self)
    }
}
