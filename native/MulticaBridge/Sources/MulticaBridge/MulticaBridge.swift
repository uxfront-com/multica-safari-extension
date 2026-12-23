import Foundation

/// Answers the extension's messages. It's the only part that reads the sign-in or talks to Multica.
public struct MulticaBridge: Sendable {
    private let folder: URL
    private let session: URLSession

    public init() {
        self.init(folder: Self.homeFolder.appending(path: ".multica"), session: .init(configuration: .ephemeral))
    }

    init(folder: URL, session: URLSession) {
        self.folder = folder
        self.session = session
    }

    /// Takes a message as Safari delivers it, and returns a reply made of property list values.
    public func reply(to message: Any?) async -> [String: Any] {
        do {
            guard let op = (message as? [String: Any])?["op"] as? String, op == "checkSignIn" else {
                throw BridgeError(code: "unknown_operation", message: "The extension asked for something its native part doesn't do.")
            }
            try await checkSignIn()
            return ["ok": true]
        } catch let error as BridgeError {
            return ["ok": false, "code": error.code, "message": error.message]
        } catch {
            return ["ok": false, "code": "unexpected", "message": "The native part failed (\((error as NSError).domain))."]
        }
    }

    /// Reads the saved sign-in, then calls the server's public `/api/config`, without the token.
    private func checkSignIn() async throws {
        let signIn = try SavedSignIn.read(from: folder)
        var request = URLRequest(url: signIn.server.appending(path: "api/config"))
        request.timeoutInterval = Self.callTimeout
        let response: URLResponse
        do {
            (_, response) = try await session.data(for: request)
        } catch {
            let cause = error as NSError
            throw BridgeError(code: "server_unreachable", message: "Multica didn't answer (\(cause.domain) \(cause.code)).")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            throw BridgeError(code: "server_refused", message: "Multica answered \(status).")
        }
    }

    private static let callTimeout: TimeInterval = 15

    /// The person's home folder. Inside the sandbox, `NSHomeDirectory()` is the extension's own container.
    private static var homeFolder: URL {
        guard let entry = getpwuid(getuid()), let path = entry.pointee.pw_dir else {
            return URL(filePath: NSHomeDirectory())
        }
        return URL(filePath: String(cString: path))
    }
}
