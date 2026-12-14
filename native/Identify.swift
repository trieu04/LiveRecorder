import AVFoundation
import ShazamKit

struct Track: Encodable {
    let title: String
    let artist: String?
    let url: URL?
}

@main
struct Identify {
    static func main() async throws {
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: CommandLine.arguments[1]))
        guard file.length > 0, let buffer = AVAudioPCMBuffer(
            pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)
        ) else { exit(2) }
        try file.read(into: buffer)
        let generator = SHSignatureGenerator()
        try generator.append(buffer, at: nil)
        let signature = generator.signature()
        let result = await SHSession().result(from: signature)
        var track: Track?
        switch result {
        case .match(let match):
            if let item = match.mediaItems.first, let title = item.title {
                track = Track(title: title, artist: item.artist, url: item.webURL ?? item.appleMusicURL)
            }
        case .noMatch:
            break
        case .error(let error, _):
            FileHandle.standardError.write(Data("\(error as NSError)\n".utf8))
            exit(3)
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(track))
    }
}
