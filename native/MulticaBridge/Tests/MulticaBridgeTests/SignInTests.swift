import Foundation
import Testing
@testable import MulticaBridge

@Suite struct SignInTests {
    private let fixture = Fixture()
    private let message = ["op": "workspaces"]

    @Test func saysToSignInWithoutTheAppsFiles() async {
        #expect(await fixture.reply(to: message).code == "not_signed_in")
    }

    @Test(arguments: [#"{}"#, #"{"token":""}"#, #"{"token":null}"#])
    func saysToSignInWithoutAToken(config: String) async throws {
        try fixture.signIn(to: "https://multica.example:8080", config: config)
        let reply = await fixture.reply(to: message)
        #expect(reply.code == "not_signed_in")
        #expect(reply.delivery == "refused")
    }

    @Test func neverFallsBackToTheDefaultProfile() async throws {
        try fixture.write(#"{"apiUrl":"https://multica.example","appUrl":"https://app.example"}"#, to: "desktop.json")
        try fixture.write(#"{"token":"\#(token)"}"#, to: "config.json")
        #expect(await fixture.reply(to: message).code == "not_signed_in")
    }

    @Test(arguments: [
        "", "[]", "{",
        #"{"apiUrl":"","appUrl":"https://app.example"}"#,
        #"{"apiUrl":"file:///etc","appUrl":"https://app.example"}"#,
        #"{"apiUrl":"https://","appUrl":"https://app.example"}"#,
        #"{"apiUrl":"https://multica.example"}"#,
        #"{"apiUrl":"https://multica.example","appUrl":"javascript:alert(1)"}"#,
    ])
    func refusesABrokenDesktopFile(contents: String) async throws {
        try fixture.write(contents, to: "desktop.json")
        #expect(await fixture.reply(to: message).code == "config_invalid")
    }

    @Test func namesTheCauseWhenAFileCannotBeRead() async throws {
        try fixture.signIn(to: "https://multica.example")
        let file = fixture.folder.appending(path: "desktop.json")
        try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: file.path())
        #expect(await fixture.reply(to: message).message?.contains("NSCocoaErrorDomain 257") == true)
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
}
