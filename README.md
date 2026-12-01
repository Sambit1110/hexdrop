# Hexdrop

**Drop a file, do anything with it. By [Hextrove](https://hextrove.pages.dev).**

Compress, convert, merge and resize PDFs, photos, videos and audio. Make photos and signatures fit exam and job forms. Hide your Aadhaar, PAN and phone number before you share a document. Pull the text out of a scan.

Hexdrop runs entirely on your computer. No account, no upload, no limits, no watermark. Your files never leave your computer.

## Download

Get the latest version from **[hextrove.pages.dev](https://hextrove.pages.dev/#apps)** or the [Releases page](https://github.com/Sambit1110/hexdrop/releases/latest).

| Platform | File |
|---|---|
| Mac (Apple silicon and Intel) | [Hexdrop-mac.dmg](https://github.com/Sambit1110/hexdrop/releases/latest/download/Hexdrop-mac.dmg) |
| Windows 10 and 11 | [Hexdrop-windows-setup.exe](https://github.com/Sambit1110/hexdrop/releases/latest/download/Hexdrop-windows-setup.exe) |
| Linux: Ubuntu, Debian (small) | [Hexdrop-linux.deb](https://github.com/Sambit1110/hexdrop/releases/latest/download/Hexdrop-linux.deb) |
| Linux: any distribution | [Hexdrop-linux.AppImage](https://github.com/Sambit1110/hexdrop/releases/latest/download/Hexdrop-linux.AppImage) |

**First launch.** Hexdrop is in beta and not code-signed yet, so your computer asks once:

- **Mac:** "Apple could not verify…". Open System Settings → Privacy & Security → **Open Anyway**.
- **Windows:** "Windows protected your PC". Click **More info** → **Run anyway**.
- **Linux:** `sudo apt install ./Hexdrop-linux.deb`, or make the AppImage executable (`chmod +x Hexdrop-linux.AppImage`) and open it.

## What it does

- **Form-ready presets.** Photo, signature, thumb impression and declaration sizes for bank exams (IBPS, SBI, RRB), SSC, UPSC, NEET, JEE Main and CUET, plus your own. Crop, clean up the paper, and get a JPG with the exact pixels and a size inside the KB range. Rules change every year, so every number can be edited.
- **PDF:** compress (keeping text sharp, under a size limit, or as small as possible), combine PDFs and photos, split or pick pages, delete and rotate pages, PDF to images, photos to PDF.
- **Images:** compress, fit a size limit, resize, crop, convert to JPG or PNG. Phone photos come out the right way up.
- **Documents:**
  - **Hide private details.** Finds Aadhaar, VID, PAN, phone numbers and emails, and blurs them so heavily they can't be read or sharpened back. You can add your own boxes and a "shared only for… on <date>" watermark. Screenshots of the window are blocked while your document is on screen (Mac and Windows).
  - **Copy the text** from PDFs, scans and photos (English).
  - **Sign a PDF** with a photo of your signature.
- **Video and audio:** compress video (smaller, or under a size limit), convert to MP4, save the audio as MP3, convert audio to MP3, using your computer's own video hardware.
- **Never overwrites anything.** Results are saved next to the original as `name (compressed).pdf` and so on.

## Develop

Requires Node.js 20.19+ and Rust (stable).

```bash
npm install
npm run tauri dev     # run the app
npm test              # run the tests (and cargo test in src-tauri)
npm run tauri build   # build an installer for this computer
```

Text recognition uses [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), PDF pages are drawn with [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0), PDFs are edited with [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), and video and audio go through [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0). All of them are bundled; nothing is downloaded at runtime.

## License

[MIT](LICENSE) © 2026 Hextrove
