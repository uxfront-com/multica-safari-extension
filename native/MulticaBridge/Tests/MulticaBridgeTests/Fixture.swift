import Foundation
@testable import MulticaBridge

let token = "mul_not-a-real-token"

enum ID {
    static let studio = "11111111-1111-4111-8111-111111111111"
    static let lab = "22222222-2222-4222-8222-222222222222"
    static let project = "33333333-3333-4333-8333-333333333333"
    static let agent = "44444444-4444-4444-8444-444444444444"
    static let chat = "55555555-5555-4555-8555-555555555555"
    static let submission = "66666666-6666-4666-8666-666666666666"
    static let image = "77777777-7777-4777-8777-777777777777"
}

/// A `.multica` folder of its own, and a bridge that reads it.
final class Fixture {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)

    deinit { try? FileManager.default.removeItem(at: folder) }

    /// Signs in to a server, as the Multica app would.
    func signIn(to address: String, config: String = #"{"token":"\#(token)"}"#) throws {
        try write(#"{"apiUrl":"\#(address)","appUrl":"https://app.example"}"#, to: "desktop.json")
        let profile = SavedSignIn.profileName(for: URL(string: address)!)!
        try write(config, to: "profiles/\(profile)/config.json")
    }

    func write(_ contents: String, to path: String) throws {
        let file = folder.appending(path: path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: file)
    }

    /// The bridge's reply, checked to be JSON that Safari can hand to the extension.
    func reply(to message: Any?, timeouts: MulticaAPI.Timeouts = .init()) async -> Reply {
        let fields = await MulticaBridge(folder: folder, timeouts: timeouts).reply(to: message)
        let data = try! JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys, .withoutEscapingSlashes])
        return Reply(fields: fields, text: String(decoding: data, as: UTF8.self))
    }
}

struct Reply {
    let fields: [String: Any]
    let text: String

    var isOK: Bool { fields["ok"] as? Bool == true }
    var code: String? { fields["code"] as? String }
    var message: String? { fields["message"] as? String }
    var delivery: String? { fields["delivery"] as? String }
    var status: Int? { fields["status"] as? Int }
    var value: [String: Any] { fields["value"] as? [String: Any] ?? [:] }
}
