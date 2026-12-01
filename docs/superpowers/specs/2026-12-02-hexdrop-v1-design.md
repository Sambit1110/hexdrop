# Hexdrop v0.1 — design

Status: the owner told us to build all of it and ship it to the website without a review round
(2 Dec 2026), so this document records decisions rather than proposals.

## Intent

Hexdrop is Hextrove's third free desktop app: **drop a file, do anything with it**. It replaces the
"Hexvault" placeholder on hextrove.pages.dev.

Almost every PC user regularly compresses, converts, merges or resizes files, and today most of them
upload private documents (marksheets, IDs, bank statements) to sites like iLovePDF and Smallpdf that
add limits, watermarks and subscriptions. Hexdrop does the same jobs **offline**, with no account, no
limits and no upload. That is the Hextrove promise: *software you own*.

What makes it different: **form-ready presets for Indian exam and job applications** (photo,
signature, thumb impression, declaration, document PDF sized to the portal's KB and pixel rules), and
**hiding private details** (Aadhaar, PAN, phone numbers) before sharing a document.

Audience: students, job seekers and office workers in India first; everyone second. Most of them use
**Windows**, so Windows behaviour matters most.

## Goals (v0.1 ships all four groups)

1. **PDF:** merge, split / extract pages, rotate, delete pages, compress (keep text, or smallest),
   compress to a target size, PDF → images, images → PDF.
2. **Images:** resize, compress, compress to a target size, convert (JPG / PNG / WebP input → JPG or
   PNG), crop; exam presets with exact pixel size and KB range; "clean up" for signature and thumb
   photos (paper made white, ink kept dark).
3. **Documents:** hide private details (auto-detect Aadhaar, VID, PAN, phone, email; draw extra boxes
   by hand; keep the last 4 digits of Aadhaar as UIDAI's masked Aadhaar does; optional "shared only
   for … on <date>" watermark); extract text (PDF text layer, or OCR for scans and photos); sign a PDF
   by placing a signature image.
4. **Video and audio:** compress a video (smaller, or to a target size), convert to MP4, extract audio
   to MP3, convert audio to MP3.

## Non-goals

- Word ↔ PDF, Excel, PowerPoint (needs LibreOffice-sized libraries).
- iPhone HEIC input (no decoder we can safely bundle; most of the audience uses Android).
- Batch automation, watch folders, cloud anything, accounts, telemetry, auto-update.
- Mobile apps.

## Anti-goals (failure even if it works)

- Any network request. Fonts, OCR data, PDF engine and ffmpeg are all bundled.
- Overwriting or deleting the user's original file. Outputs are new files.
- A "hidden" detail that can still be recovered. Redacted output is flattened to pixels, never a
  black box drawn over live text.
- Presenting exam rules as authoritative. Rules change every year and sources disagree, so every
  preset shows its numbers, its "last checked" month, and can be edited before saving.

## Constraints

- Same stack and conventions as Hexflow and Hexnote: Tauri 2, React 19, TypeScript, Vite, Tailwind 4,
  Vitest + Testing Library, Rust edition 2024; Hextrove look (bone / soot, Marcellus + Geist), light
  and dark themes.
- Release like Hexnote: tag `v*` → GitHub Actions builds Mac (universal dmg), Windows (NSIS), Linux
  (AppImage + deb), uploads stable names `Hexdrop-mac.dmg`, `Hexdrop-windows-setup.exe`,
  `Hexdrop-linux.AppImage`, `Hexdrop-linux.deb`, then publishes.
- Commits use the owner's git identity, with no Co-Authored-By or Claude lines.
- MIT licence for Hexdrop. Only npm and crates.io dependencies; no third-party binaries.

## Approaches considered

1. **Everything in Rust** (lopdf for PDF, image crate, pdfium for rendering, tesseract-rs, ffmpeg
   sidecar). Fast, but pdfium and tesseract need native libraries per platform and redaction /
   signing UIs need rendered pages in the window anyway.
2. **Everything in the window** (pdf-lib, pdf.js, canvas, tesseract.js, ffmpeg.wasm). No native
   pieces, but canvas JPEG quality control is coarse, image work can't be unit-tested in jsdom, and
   ffmpeg.wasm is 5–10× slower than native for video.
3. **Hybrid (chosen).** Rust does the work that needs speed and exact control: file IO and image
   decode / crop / resize / encode / target-size search. The window does PDF work with pdf-lib (pure
   JS, testable in Node), renders pages with pdf.js, runs OCR with tesseract.js from bundled files,
   and does video and audio with WebCodecs + Mediabunny. Nothing needs a system library or a bundled
   executable.

## Decided design

### Screens

```
┌ Hexdrop ─────────────────────────────────────────────────────────┐
│  What are you uploading?                                         │
│  [Exam photo] [Signature] [Thumb impression] [Declaration]       │
│  [Document PDF] [Hide details on an ID]                          │
│ ┌──────────────────────────────────────────────────────────────┐ │
│ │        Or drop any file here: PDF, photo, video or audio      │ │
│ │                       [Choose files]                          │ │
│ └──────────────────────────────────────────────────────────────┘ │
│  All tools   PDF · Images · Documents · Video and audio          │
└──────────────────────────────────────────────────────────────────┘
```

- **Home:** form presets first (the reason people share Hexdrop), a big drop area, and every tool
  listed by group underneath.
- **Workspace:** the dropped files on the left (thumbnails, size, pages); on the right the actions
  that fit those files, most likely first (a 4 MB PDF suggests "Compress"; two PDFs suggest "Merge";
  a photo suggests "Compress" and "Resize"; a video suggests "Compress").
- **Action panel:** the chosen action's options, a Start button, a progress bar for long jobs, then a
  **result**: before → after size, a tick when a preset's limits are met, "Show in folder", "Open",
  and "Do something else with it" (the output becomes the new input).
- **Preset flow:** pick exam → pick item → choose a photo → crop to the required shape → (clean up,
  for signature / thumb) → save. Numbers are shown and editable; "Last checked Dec 2026, confirm with
  your notice".
- **Hide details:** pages shown with detected areas outlined; click to toggle; drag to add a box;
  options for "keep last 4 digits of Aadhaar" and a watermark line; save as PDF or JPG.
- **Sign a PDF:** choose a signature image, click where it goes, resize, save.
- **Extract text:** text shown with Copy and "Save as .txt".

### Files

- Input: drag and drop onto the window (Tauri gives paths) or a file picker. Files are read through a
  Rust command; video and audio are never read into the window (ffmpeg works on the path).
- Output: saved **next to the original** as `<name> (<what>).<ext>`, e.g. `marksheet (compressed).pdf`,
  never overwriting (`… (compressed 2).pdf`). If that folder can't be written, save to Downloads and
  say so.

### Presets (data, editable)

Each preset: label, item, format JPG, exact width × height in pixels, min and max KB, notes, checked
month. Starting set (checked Dec 2026, from published notices and widely repeated guides; sources
disagree, so the UI says to confirm):

| Exam | Item | Pixels (W×H) | KB |
|---|---|---|---|
| Bank exams (IBPS, SBI, RRB) | Photo | 200×230 | 20–50 |
| | Signature | 140×60 | 10–20 |
| | Left thumb | 240×240 | 20–50 |
| | Handwritten declaration | 800×400 | 50–100 |
| SSC (CGL, CHSL, MTS, GD) | Signature | 140×60 | 10–20 |
| UPSC | Photo | 400×500 | 20–200 |
| | Signature | 400×150 | 20–100 |
| NEET (NTA) | Passport photo | 350×450 | 10–200 |
| | Postcard photo (4×6 in) | 1200×1800 | 10–200 |
| | Signature | 350×150 | 4–30 |
| | Left thumb | 350×350 | 10–200 |
| JEE Main / CUET (NTA) | Photo | 350×450 | 10–200 |
| | Signature | 350×150 | 10–100 |
| General | Passport-size photo (3.5×4.5 cm) | 413×531 | up to 100 |
| Custom | any | any | any |

SSC captures the photo live during the application, so it has no photo preset; the UI says so.
Document PDF presets: under 100 KB, 200 KB, 300 KB, 500 KB, 1 MB, 2 MB, or custom.

### Image engine (Rust)

`decode` (JPEG, PNG, WebP, BMP, TIFF, GIF; EXIF orientation applied) → optional `crop` (rectangle in
source pixels) → `resize` (exact size, or fit within a box keeping proportions) → flatten
transparency onto white → optional `clean` (stretch levels so paper becomes white and ink stays dark;
for signature and thumb photos) → `encode` JPEG (quality 1–100) or PNG.

**Target size:** for a KB range, binary-search JPEG quality (fixed dimensions); if quality 10 is still
too large and dimensions are free, scale down 10% at a time and search again; if the smallest output
is still under the minimum (common for tiny signature images), raise quality first and then pad file
size with a JPEG comment segment so the file meets the portal's minimum without changing the image.
Return the bytes and the achieved quality / size.

### PDF (window, pdf-lib)

Merge, split (ranges like `1-3, 5, 8-`), rotate, delete, extract, images → PDF (A4, photo fitted with
a margin, or page sized to the photo), place an image (signature) on a page, add a text watermark.
**Compress, keeping text:** find image objects (JPEG, and 8-bit RGB / grey uncompressed or Flate
images without masks), send each to the Rust engine to downscale (≈150 dpi worth) and re-encode,
replace only when smaller. **Compress, smallest:** render each page with pdf.js to a JPEG and rebuild
the PDF from those (text stops being selectable; the UI says so). **Target size:** try keep-text
first at falling quality, then smallest at falling resolution, stop at the first result under the
target; report if impossible.

### Hide details (window)

Render pages (pdf.js) or load the image at a resolution good for OCR; OCR with tesseract.js
(English, bundled); find matches on the recognised words:

- Aadhaar: 12 digits (often 4-4-4 across words), first digit 2–9, valid Verhoeff check digit.
- VID: 16 digits in 4-4-4-4 groups.
- PAN: `[A-Z]{5}[0-9]{4}[A-Z]`.
- Phone: Indian mobile, 10 digits starting 6–9, optional `+91` / `0`.
- Email addresses.

Each match becomes a box (for Aadhaar with "keep last 4", the box covers the first 8 digits only).
Output is drawn as pixels: page image + filled boxes (+ watermark), saved as JPG or rebuilt as an
image PDF.

### Video and audio (window, WebCodecs + Mediabunny)

No ffmpeg: bundling third-party ffmpeg binaries is a supply-chain risk we won't take, and it would
add 60–150 MB. Instead the window uses the computer's own encoders through WebCodecs, with
**Mediabunny** (MPL-2.0, npm) reading and writing the containers (MP4, MOV, WebM, MKV, MP3, WAV,
OGG…) and `@mediabunny/mp3-encoder` (LAME in WebAssembly) for MP3 output. Video files are streamed
from disk in chunks through a Rust `read_range` command, never loaded whole. Recipes: smaller (H.264,
long side ≤1280, ≈1.5 Mbps, AAC 96k), target size (video bitrate = target bits ÷ duration − audio),
convert to MP4 (H.264 + AAC), extract audio (MP3 192k), audio to MP3. Each tool checks what the
computer can encode first and explains plainly when it can't (likely on some Linux systems).

## Left to the builder

Visual details within the Hextrove style, exact copy, keyboard shortcuts, the order of suggested
actions beyond the examples above, and how the crop box and signature placement feel.

## Risks

- Windows can only be checked through CI builds and a smoke test; the owner should try it on a
  Windows PC before promoting it.
- OCR on phone photos of ID cards is imperfect; manual boxes are the safety net and the UI says to
  check every page before sharing.
- Video and audio depend on each system's WebCodecs support (WebView2 on Windows is strongest,
  WebKit on Mac good, WebKitGTK on Linux may lack it); tools feature-detect and say when unavailable.
