import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

// 教練去背照（使用者 2026-11-28）：用 macOS 內建 Vision 的前景實例遮罩抽出人物、背景透明，不需額外套件。
// 用法：lift-subject <輸入圖> <輸出 PNG>；找不到主體時結束代碼 3。由 scripts/sync-coach-cutouts.mts 編譯並呼叫。
let args = CommandLine.arguments
guard args.count == 3 else { fputs("usage: lift in out\n", stderr); exit(2) }
let url = URL(fileURLWithPath: args[1])
guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
      let cg = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fputs("read fail\n", stderr); exit(1) }
let req = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(cgImage: cg)
try handler.perform([req])
guard let obs = req.results?.first, !obs.allInstances.isEmpty else { fputs("no subject\n", stderr); exit(3) }
let buf = try obs.generateMaskedImage(ofInstances: obs.allInstances, from: handler, croppedToInstancesExtent: false)
let ci = CIImage(cvPixelBuffer: buf)
let ctx = CIContext()
guard let out = ctx.createCGImage(ci, from: ci.extent),
      let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(1) }
CGImageDestinationAddImage(dest, out, nil)
guard CGImageDestinationFinalize(dest) else { exit(1) }
