import Foundation

/// Stands in for Multica's server. The suite that uses it is serialized, so its state isn't shared.
final class StubServer: URLProtocol {
    nonisolated(unsafe) static var answer: (URLRequest) -> Result<Int, URLError> = { _ in .success(200) }
    nonisolated(unsafe) static var requests: [URLRequest] = []

    override class func canInit(with _: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.requests.append(request)
        switch Self.answer(request) {
        case let .success(status):
            let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocolDidFinishLoading(self)
        case let .failure(error):
            client?.urlProtocol(self, didFailWithError: error)
        }
    }
}
