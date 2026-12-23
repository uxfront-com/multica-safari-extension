/// A failure the extension can show. Its message never holds the token or the server's address.
struct BridgeError: Error, Equatable {
    let code: String
    let message: String
}
