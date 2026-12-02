// Copies the OCR engine and English language data out of node_modules into public/vendor,
// so Hexdrop loads them from inside the app and never from the internet.
import { copyFileSync, cpSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = (p) => join(root, 'node_modules', p)
const out = (p) => join(root, 'public', 'vendor', p)
// start clean so files dropped from this list don't linger in the app
rmSync(join(root, 'public', 'vendor'), { recursive: true, force: true })

const files = [
  [nm('tesseract.js/dist/worker.min.js'), out('tesseract/worker.min.js')],
  // the LSTM engine in three CPU flavours; tesseract.js picks the fastest the computer supports
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map((n) => [
    nm(`tesseract.js-core/${n}.wasm.js`), out(`tesseract/core/${n}.wasm.js`),
  ]),
  [nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), out('tesseract/lang/eng.traineddata.gz')],
  // white backgrounds: Google's selfie segmenter (Apache-2.0), kept in the repo under assets/models
  [join(root, 'assets/models/selfie_segmenter.tflite'), out('mediapipe/selfie_segmenter.tflite')],
  // MediaPipe's WebAssembly runtime (the classic-script variant it loads by default)
  ...['vision_wasm_internal.js', 'vision_wasm_internal.wasm'].map((f) => [nm(`@mediapipe/tasks-vision/wasm/${f}`), out(`mediapipe/wasm/${f}`)]),
]

// pdf.js: character maps (Indian and East Asian fonts), the 14 standard fonts, colour profiles,
// and the WebAssembly decoders for JPEG 2000 and JBIG2 images common in scanned PDFs
const dirs = [
  ...['cmaps', 'standard_fonts', 'iccs', 'wasm'].map((d) => [nm(`pdfjs-dist/${d}`), out(`pdfjs/${d}`)]),
]

for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`)
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
for (const [from, to] of dirs) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`)
  cpSync(from, to, { recursive: true })
}
console.log(`vendor: copied ${files.length} files and ${dirs.length} folders to public/vendor`)
