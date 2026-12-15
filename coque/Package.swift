// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Lyra",
    platforms: [.macOS(.v13)],
    targets: [
        .target(name: "LyraCore"),
        .executableTarget(name: "Lyra", dependencies: ["LyraCore"]),
        .testTarget(name: "LyraCoreTests", dependencies: ["LyraCore"]),
    ]
)
