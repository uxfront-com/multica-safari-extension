import Foundation

/// The sign-in the Multica app keeps on this Mac.
struct SavedSignIn {
    let server: URL
    let token: String

    /// Reads the sign-in from a `.multica` folder. It takes the Multica app's own profile and no other,
    /// since the default profile belongs to the terminal and can point at another server.
    static func read(from folder: URL) throws -> SavedSignIn {
        let desktop: DesktopFile = try decode(folder.appending(path: "desktop.json"))
        guard let server = URL(string: desktop.apiUrl), let profile = profileName(for: server) else {
            throw BridgeError(code: "config_invalid", message: "desktop.json has no usable server address.")
        }
        let config: ProfileFile = try decode(folder.appending(path: "profiles/\(profile)/config.json"))
        guard let token = config.token, !token.isEmpty else { throw notSignedIn }
        return SavedSignIn(server: server, token: token)
    }

    /// The Multica app names its profile `desktop-<host>`, with the port after a dash when the address has one.
    static func profileName(for server: URL) -> String? {
        guard let scheme = server.scheme, let defaultPort = ["http": 80, "https": 443][scheme],
              let host = server.host()?.lowercased(), !host.isEmpty else { return nil }
        guard let port = server.port, port != defaultPort else { return "desktop-\(host)" }
        return "desktop-\(host)-\(port)"
    }

    private struct DesktopFile: Decodable { let apiUrl: String }
    private struct ProfileFile: Decodable { let token: String? }

    private static let notSignedIn = BridgeError(
        code: "not_signed_in",
        message: "Sign in to the Multica app on this Mac, then try again."
    )

    private static func decode<T: Decodable>(_ file: URL) throws -> T {
        let data: Data
        do {
            data = try Data(contentsOf: file)
        } catch CocoaError.fileReadNoSuchFile {
            throw notSignedIn
        } catch {
            // The domain and code tell a sandbox refusal (NSCocoaErrorDomain 257) from other failures.
            let cause = error as NSError
            throw BridgeError(
                code: "config_unreadable",
                message: "\(file.lastPathComponent) can't be read (\(cause.domain) \(cause.code))."
            )
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw BridgeError(code: "config_invalid", message: "\(file.lastPathComponent) isn't in the expected format.")
        }
    }
}
