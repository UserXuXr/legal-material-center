import Foundation
import Vision
import AppKit
for path in CommandLine.arguments.dropFirst() {
    do {
        let url = URL(fileURLWithPath: path)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.usesLanguageCorrection = true
        let handler = VNImageRequestHandler(url: url, options: [:])
        try handler.perform([request])
        let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
        let data = try JSONSerialization.data(withJSONObject: ["path": path, "text": text])
        print(String(data: data, encoding: .utf8)!)
    } catch { print("{\"error\":\"OCR failed\"}") }
}
