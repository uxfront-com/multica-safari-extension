import MulticaBridge
import SafariServices

/// Passes each message from the extension's scripts to `MulticaBridge`, and its reply back.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let message = request?.userInfo?[SFExtensionMessageKey]
        Task {
            let response = NSExtensionItem()
            response.userInfo = [SFExtensionMessageKey: await MulticaBridge().reply(to: message)]
            context.completeRequest(returningItems: [response])
        }
    }
}
