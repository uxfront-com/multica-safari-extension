/// A failure the extension can show. Its message never holds the token.
struct BridgeError: Error, Equatable {
    /// Whether Multica may have acted on the request.
    enum Delivery: String {
        /// It didn't: the server answered 4xx, or the request never left this Mac.
        case refused
        /// It may have: the answer was lost, or isn't one that rules it out.
        case unknown
    }

    let code: String
    let message: String
    var delivery = Delivery.refused
    var status: Int?
}
