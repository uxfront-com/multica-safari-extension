// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "MulticaBridge",
    platforms: [.macOS(.v14)],
    products: [.library(name: "MulticaBridge", targets: ["MulticaBridge"])],
    targets: [
        .target(name: "MulticaBridge"),
        .testTarget(name: "MulticaBridgeTests", dependencies: ["MulticaBridge"]),
    ]
)
