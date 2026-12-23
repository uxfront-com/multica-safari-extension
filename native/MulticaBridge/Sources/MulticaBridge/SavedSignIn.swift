import Foundation

/// The sign-in the Multica app keeps on this Mac.
struct SavedSignIn {
    /// Multica's API.
    let server: URL
    /// Multica's web app, which the link to a chat opens.
    let app: URL
    let token: String

    /// Reads the sign-in from a `.multica` folder. It takes the Multica app's own profile and no other,
    /// since the default profile belongs to the terminal and can point at another server.
    static func read(from folder: URL) throws -> SavedSignIn {
        let desktop: DesktopFile = try decode(folder.appending(path: "desktop.json"))
        guard let server = URL(string: desktop.apiUrl), let profile = profileName(for: server),
              let app = URL(string: desktop.appUrl), profileName(for: app) != nil else {
            throw BridgeError(code: "config_invalid", message: "desktop.json has no usable server address.")
        }
        let config: ProfileFile = try decode(folder.appending(path: "profiles/\(profile)/config.json"))
        guard let token = config.token, !token.isEmpty else { throw notSignedIn }
        return SavedSignIn(server: server, app: app, token: token)
    }

    /// The Multica app names its profile `desktop-<host>`, with the port after a dash when the address has one.
    /// It's `nil` for an address that isn't on the web.
    static func profileName(for server: URL) -> String? {
        guard let scheme = server.scheme, let defaultPort = ["http": 80, "https": 443][scheme],
              let host = server.host()?.lowercased(), !host.isEmpty else { return nil }
        guard let port = server.port, port != defaultPort else { return "desktop-\(host)" }
        return "desktop-\(host)-\(port)"
    }

    private struct DesktopFile: Decodable {
        let apiUrl: String
        let appUrl: String
    }

    private struct ProfileFile: Decodable { let token: String? }

    static let notSignedIn = BridgeError(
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
