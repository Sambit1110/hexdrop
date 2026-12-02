# Hexdrop v0.2 — design

Approved by the owner on 2 Dec 2026 ("yes make it… also make the UI look good"), including downloading
the MediaPipe selfie segmenter model (~250 KB, Apache-2.0) from Google's official model storage.

## Intent

Make Hexdrop the tool students reach for every exam season and everyone keeps installed: do the
stressful jobs online tools do badly (complete exam form packs, scanning paper with a phone, passport
photo prints) and be one right-click away.

## Features

1. **Exam Form Pack.** Pick an exam → guided steps for each preset item (photo, signature, thumb,
   declaration) → optional document PDFs under a size limit → everything saved into one new folder
   `Downloads/<Exam> form files <d Mon>` with plain names (`photo.jpg`, `signature.jpg`,
   `left thumb.jpg`, `declaration.jpg`, `<document>.pdf`) and a checklist screen showing each file's
   pixels/KB against the rules. Steps can be skipped and redone.
   - **White background** (photo items): MediaPipe selfie segmenter finds the person; everything else
     becomes white. Off by default, one tick box, with a before/after preview.
   - **Name and date on photo:** a white strip at the bottom of the photo with the name (typed) and the
     date (defaults to today, editable), inside the required pixel size. On by default for NEET photos.
2. **Scan.** Phone photos of paper → Hexdrop guesses the page corners (largest bright region), the
   person drags them if needed → straightened page (A4-ish proportions from the corners) → clean-up:
   "Black and white" (crisp text on white) or "Colour" (whiter paper, same colours) → one PDF (pages in
   order), optional size limit via the existing PDF fitter.
3. **Right-click.** Windows: per-user context menu "Hexdrop" on every file with Compress, Convert to
   PDF and Open in Hexdrop (installed/removed by the installer, HKCU only, defaults untouched). Mac and
   Linux: "Open With → Hexdrop" (file associations as an alternate handler, macOS/Linux configs only).
   A single Hexdrop window: further launches send their files to it.
4. **Passport photo sheet.** One passport-size photo (from the preset flow or any photo, cropped
   3.5 × 4.5 cm) → 8 copies on a 6 × 4 inch landscape sheet at 300 dpi with light cutting guides →
   JPG and PDF.
5. **Interface polish.** A clearer home (exam pack and the big tools first, icons for every tool),
   thumbnails for photos in the file list, consistent headers, and better empty and result states.

## Non-goals

Auto-updating exam rules online, hard-coded portals, OCR in other languages, Windows "Open with"
default-app changes, a Finder Sync extension.

## Decided how

- Background removal and name/date run in the window (canvas + `@mediapipe/tasks-vision`, model and
  wasm bundled under `public/vendor/mediapipe`); the result goes to the Rust engine for exact pixels and
  the KB range.
- Scan straightening and clean-up run in Rust (`imageproc` projective warp; "black and white" = local
  adaptive threshold; "colour" = the existing paper clean-up keeping colour).
- The print sheet is drawn in the window (canvas, 1800 × 1200 px) and saved as JPG and a 6 × 4 in PDF.
- Launch arguments: `[--action <id>] <paths…>`; `tauri-plugin-single-instance` forwards later launches;
  macOS `RunEvent::Opened` forwards Finder opens.
- Pack files go through a Rust `save_in_folder(folder, name, bytes)` that creates the folder once
  (numbered if it exists) and never overwrites.

## Left to the builder

Visual details, copy, the exact corner-guess heuristic, step layout.
