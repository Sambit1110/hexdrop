// Copies the OCR engine and English language data out of node_modules into public/vendor,
// so Hexdrop loads them from inside the app and never from the internet.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = (p) => join(root, 'node_modules', p)
const out = (p) => join(root, 'public', 'vendor', p)

const files = [
  [nm('tesseract.js/dist/worker.min.js'), out('tesseract/worker.min.js')],
  // the LSTM engine in three CPU flavours; tesseract.js picks the fastest the computer supports
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map((n) => [
    nm(`tesseract.js-core/${n}.wasm.js`), out(`tesseract/core/${n}.wasm.js`),
  ]),
  [nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), out('tesseract/lang/eng.traineddata.gz')],
]

for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`)
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
console.log(`vendor: copied ${files.length} files to public/vendor`)
