import Foundation
import Network
import os

/// Stands in for Multica's server: a real HTTP server on this Mac, so a lost connection is really lost.
final class StubServer: Sendable {
    struct Request: Sendable {
        let method: String
        let path: String
        let headers: [String: String]
        let body: Data

        var json: [String: Any] { (try? JSONSerialization.jsonObject(with: body) as? [String: Any]) ?? [:] }
    }

    enum Answer: Sendable {
        case json(Int, String)
        case redirect(to: String)
        /// Takes the request, then closes the connection without an answer.
        case drop
        /// Takes the request and never answers.
        case silence
    }

    let port: UInt16
    private let listener: NWListener
    private let received = OSAllocatedUnfairLock<[Request]>(initialState: [])

    var requests: [Request] { received.withLock { $0 } }
    var address: String { "http://127.0.0.1:\(port)" }

    init(answer: @escaping @Sendable (Request) -> Answer) async throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
        let listener = try NWListener(using: parameters)
        self.listener = listener
        let connections = OSAllocatedUnfairLock<(@Sendable (NWConnection) -> Void)?>(initialState: nil)
        listener.newConnectionHandler = { connection in connections.withLock { $0 }?(connection) }
        port = await withCheckedContinuation { ready in
            listener.stateUpdateHandler = { state in
                if case .ready = state { ready.resume(returning: listener.port!.rawValue) }
            }
            listener.start(queue: .global())
        }
        connections.withLock { handler in
            handler = { [weak self] connection in
                connection.start(queue: .global())
                self?.read(connection, Data(), answer)
            }
        }
    }

    func stop() { listener.cancel() }

    private func read(_ connection: NWConnection, _ soFar: Data, _ answer: @escaping @Sendable (Request) -> Answer) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, isComplete, error in
            guard let self, error == nil else { return connection.cancel() }
            let bytes = soFar + (data ?? Data())
            guard let request = Self.parse(bytes) else {
                return isComplete ? connection.cancel() : self.read(connection, bytes, answer)
            }
            self.received.withLock { $0.append(request) }
            switch answer(request) {
            case let .json(status, body):
                Self.send("HTTP/1.1 \(status) Stub\r\nContent-Type: application/json\r\nContent-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)", on: connection)
            case let .redirect(address):
                Self.send("HTTP/1.1 307 Stub\r\nLocation: \(address)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", on: connection)
            case .drop:
                connection.cancel()
            case .silence:
                break
            }
        }
    }

    private static func send(_ response: String, on connection: NWConnection) {
        connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
    }

    /// Returns `nil` until the whole request has arrived.
    private static func parse(_ bytes: Data) -> Request? {
        guard let end = bytes.range(of: Data("\r\n\r\n".utf8)) else { return nil }
        let lines = String(decoding: bytes[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let start = lines[0].split(separator: " ")
        let headers = Dictionary(uniqueKeysWithValues: lines.dropFirst().compactMap { line -> (String, String)? in
            let parts = line.split(separator: ":", maxSplits: 1)
            return parts.count == 2 ? (parts[0].lowercased(), parts[1].trimmingCharacters(in: .whitespaces)) : nil
        })
        let body = Data(bytes[end.upperBound...])
        guard body.count >= Int(headers["content-length"] ?? "0")! else { return nil }
        return Request(method: String(start[0]), path: String(start[1]), headers: headers, body: body)
    }
}
