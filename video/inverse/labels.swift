// Optional on-device recognition. Only local, decoded JPEGs reach Vision.
import Foundation
import Vision

struct Region: Encodable {
    let box: [CGFloat]
    let labels: [String: Float]
}

func describe(_ url: URL) throws -> [Region] {
    let saliency = VNGenerateObjectnessBasedSaliencyImageRequest()
    let handler = VNImageRequestHandler(url: url)
    try handler.perform([saliency])
    var boxes = [CGRect(x: 0, y: 0, width: 1, height: 1)]
    boxes += (saliency.results?.first?.salientObjects ?? []).prefix(4).map { $0.boundingBox }
    return try boxes.map { box in
        let request = VNClassifyImageRequest()
        request.regionOfInterest = box
        try handler.perform([request])
        var labels: [String: Float] = [:]
        for item in (request.results ?? []).prefix(18) where item.confidence > 0.15 {
            labels[item.identifier] = item.confidence
        }
        return Region(box: [box.minX, 1 - box.maxY, box.width, box.height], labels: labels)
    }
}

let result = try CommandLine.arguments.dropFirst().map { try describe(URL(fileURLWithPath: $0)) }
FileHandle.standardOutput.write(try JSONEncoder().encode(result))
