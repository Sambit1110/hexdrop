//! The image engine: decode (upright), crop, resize, clean, encode, and hit a file-size range.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
pub struct Rect { pub x: u32, pub y: u32, pub w: u32, pub h: u32 }

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode { Exact, Fit }

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
pub struct Resize { pub width: u32, pub height: u32, pub mode: Mode }

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Format { Jpeg, Png }

/// A file-size range in KB. To pass portals whichever KB they mean, the maximum is read as
/// 1000-byte KB and the minimum as 1024-byte KB.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Target { pub min_kb: Option<f64>, pub max_kb: f64 }

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    #[serde(default)] pub crop: Option<Rect>,
    #[serde(default)] pub resize: Option<Resize>,
    #[serde(default)] pub clean: bool,
    pub format: Format,
    #[serde(default)] pub quality: Option<u8>,
    #[serde(default)] pub target: Option<Target>,
}

#[derive(Debug, Clone)]
pub struct Output { pub bytes: Vec<u8>, pub width: u32, pub height: u32, pub quality: u32 }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Info { pub width: u32, pub height: u32, pub format: String }

use image::{DynamicImage, ImageDecoder, ImageReader, RgbImage, imageops::FilterType};
use std::io::Cursor;

const UNREADABLE: &str = "This file isn't an image Hexdrop can read. Try a JPG, PNG or WebP.";

/// Decodes and turns the picture upright using its EXIF orientation (phones store portraits sideways).
pub(crate) fn decode(bytes: &[u8]) -> Result<(DynamicImage, String), String> {
    let reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().map_err(|_| UNREADABLE.to_string())?;
    let format = reader.format().map(|f| format!("{f:?}").to_lowercase()).ok_or(UNREADABLE)?;
    let mut decoder = reader.into_decoder().map_err(|_| UNREADABLE.to_string())?;
    let orientation = decoder.orientation().ok();
    let mut img = DynamicImage::from_decoder(decoder).map_err(|_| UNREADABLE.to_string())?;
    if let Some(o) = orientation {
        img.apply_orientation(o);
    }
    Ok((img, format))
}

pub fn info(bytes: &[u8]) -> Result<Info, String> {
    let (img, format) = decode(bytes)?;
    Ok(Info { width: img.width(), height: img.height(), format })
}

/// Everything before encoding: crop, resize, flatten onto white, clean.
fn prepare(bytes: &[u8], job: &Job) -> Result<RgbImage, String> {
    let (mut img, _) = decode(bytes)?;
    if let Some(r) = job.crop {
        let x = r.x.min(img.width().saturating_sub(1));
        let y = r.y.min(img.height().saturating_sub(1));
        let w = r.w.clamp(1, img.width() - x);
        let h = r.h.clamp(1, img.height() - y);
        img = img.crop_imm(x, y, w, h);
    }
    if let Some(r) = job.resize {
        img = match r.mode {
            Mode::Exact => img.resize_exact(r.width.max(1), r.height.max(1), FilterType::Lanczos3),
            Mode::Fit if img.width() > r.width || img.height() > r.height => {
                img.resize(r.width.max(1), r.height.max(1), FilterType::Lanczos3)
            }
            Mode::Fit => img,
        };
    }
    let mut rgb = flatten(&img);
    if job.clean {
        clean(&mut rgb);
    }
    Ok(rgb)
}

/// Composites any transparency onto white, since JPEGs and most forms don't allow it.
pub(crate) fn flatten(img: &DynamicImage) -> RgbImage {
    let rgba = img.to_rgba8();
    RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0;
        let a = a as u32;
        let mix = |c: u8| ((c as u32 * a + 255 * (255 - a)) / 255) as u8;
        image::Rgb([mix(r), mix(g), mix(b)])
    })
}

/// For photos of signatures and thumb prints: grey, shadowy paper becomes white and the ink
/// becomes crisp, keeping its colour (blue ink stays blue).
pub(crate) fn clean(img: &mut RgbImage) {
    let luma = |p: &image::Rgb<u8>| (p[0] as u32 * 299 + p[1] as u32 * 587 + p[2] as u32 * 114) / 1000;
    let mut hist = [0u32; 256];
    for p in img.pixels() {
        hist[luma(p) as usize] += 1;
    }
    let total = img.pixels().len() as u32;
    let level_at = |share: f32| {
        let want = (total as f32 * share) as u32;
        let mut seen = 0;
        (0..256).find(|&v| { seen += hist[v]; seen > want }).unwrap_or(255) as f32
    };
    let ink = level_at(0.01);
    let paper = level_at(0.60).max(ink + 30.0);
    // anything within 20% of the paper level counts as paper
    let cutoff = ink + (paper - ink) * 0.8;
    for p in img.pixels_mut() {
        if luma(p) as f32 >= cutoff {
            *p = image::Rgb([255, 255, 255]);
        } else {
            for c in p.0.iter_mut() {
                *c = (((*c as f32 - ink) / (cutoff - ink)) * 255.0).clamp(0.0, 255.0) as u8;
            }
        }
    }
}

fn encode_jpeg(img: &RgbImage, quality: u8) -> Vec<u8> {
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality.clamp(1, 100))
        .encode_image(img)
        .expect("encoding to memory can't fail");
    out
}

fn encode_png(img: &RgbImage) -> Vec<u8> {
    use image::codecs::png::{CompressionType, FilterType as PngFilter, PngEncoder};
    let mut out = Vec::new();
    img.write_with_encoder(PngEncoder::new_with_quality(&mut out, CompressionType::Best, PngFilter::Adaptive))
        .expect("encoding to memory can't fail");
    out
}

/// Grows a JPEG to `min` bytes with a comment segment. The picture is untouched; some portals
/// reject files that are too small, and a tiny signature can't reach 10 KB on quality alone.
fn pad_jpeg(mut jpeg: Vec<u8>, min: usize) -> Vec<u8> {
    let mut segments = Vec::new();
    let mut missing = min.saturating_sub(jpeg.len());
    while missing > 0 {
        let body = (missing.saturating_sub(4)).clamp(1, 65533);
        segments.extend_from_slice(&[0xFF, 0xFE]);
        segments.extend_from_slice(&((body + 2) as u16).to_be_bytes());
        segments.extend(std::iter::repeat_n(b' ', body));
        missing = missing.saturating_sub(body + 4);
    }
    jpeg.splice(2..2, segments);
    jpeg
}

fn kb(n: f64) -> String {
    if n.fract() == 0.0 { format!("{n:.0} KB") } else { format!("{n} KB") }
}

/// The best quality whose JPEG fits under `max` bytes, or None if even quality 5 is too big.
fn best_under(img: &RgbImage, max: usize) -> Option<(Vec<u8>, u8)> {
    let (mut lo, mut hi) = (5u8, 100u8);
    let mut best = None;
    while lo <= hi {
        let q = lo + (hi - lo) / 2;
        let bytes = encode_jpeg(img, q);
        if bytes.len() <= max {
            best = Some((bytes, q));
            lo = q + 1;
        } else {
            hi = q - 1;
        }
    }
    best
}

pub fn run(bytes: &[u8], job: &Job) -> Result<Output, String> {
    let img = prepare(bytes, job)?;
    let done = |bytes: Vec<u8>, img: &RgbImage, quality: u8| Output { bytes, width: img.width(), height: img.height(), quality: quality as u32 };
    let Some(target) = job.target else {
        return Ok(match job.format {
            Format::Png => done(encode_png(&img), &img, 100),
            Format::Jpeg => {
                let q = job.quality.unwrap_or(85);
                done(encode_jpeg(&img, q), &img, q)
            }
        });
    };
    let max = (target.max_kb * 1000.0) as usize;
    let min = target.min_kb.map(|m| (m * 1024.0).ceil() as usize).unwrap_or(0);
    if min > max {
        return Err(format!("The smallest size ({}) is bigger than the largest ({}).", kb(target.min_kb.unwrap_or(0.0)), kb(target.max_kb)));
    }
    let free = !matches!(job.resize, Some(Resize { mode: Mode::Exact, .. }));
    let mut current = img;
    loop {
        if let Some((bytes, q)) = best_under(&current, max) {
            let bytes = if bytes.len() < min { pad_jpeg(bytes, min) } else { bytes };
            return Ok(done(bytes, &current, q));
        }
        let (w, h) = (current.width() * 85 / 100, current.height() * 85 / 100);
        if !free || w.min(h) < 48 {
            return Err(format!(
                "Can't get this image under {} at this size. Try a smaller size in pixels, or a larger limit.",
                kb(target.max_kb)
            ));
        }
        current = image::imageops::resize(&current, w, h, FilterType::Lanczos3);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat, Rgb, RgbImage, Rgba, RgbaImage};

    fn encode(img: &DynamicImage, f: ImageFormat) -> Vec<u8> {
        let mut out = std::io::Cursor::new(Vec::new());
        img.write_to(&mut out, f).unwrap();
        out.into_inner()
    }
    fn noise(w: u32, h: u32) -> DynamicImage {
        let mut s: u32 = 7;
        DynamicImage::ImageRgb8(RgbImage::from_fn(w, h, |_, _| {
            s ^= s << 13; s ^= s >> 17; s ^= s << 5;
            Rgb([s as u8, (s >> 8) as u8, (s >> 16) as u8])
        }))
    }
    /// A photo-like gradient: compresses like a real face photo, not like noise.
    fn photo(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_fn(w, h, |x, y| {
            Rgb([(x * 255 / w) as u8, (y * 255 / h) as u8, ((x ^ y) % 256) as u8])
        }))
    }
    fn job(format: Format) -> Job { Job { crop: None, resize: None, clean: false, format, quality: None, target: None } }
    fn dims(bytes: &[u8]) -> (u32, u32) {
        let i = image::load_from_memory(bytes).unwrap();
        (i.width(), i.height())
    }
    /// A JPEG carrying an EXIF orientation tag, the way phones save portrait photos.
    fn jpeg_with_orientation(w: u32, h: u32, orientation: u16) -> Vec<u8> {
        let plain = encode(&photo(w, h), ImageFormat::Jpeg);
        let mut tiff = b"Exif\0\0MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01".to_vec();
        tiff.extend_from_slice(&orientation.to_be_bytes());
        tiff.extend_from_slice(&[0, 0, 0, 0, 0, 0]);
        let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
        out.extend_from_slice(&((tiff.len() + 2) as u16).to_be_bytes());
        out.extend_from_slice(&tiff);
        out.extend_from_slice(&plain[2..]);
        out
    }

    #[test]
    fn phone_portrait_photos_come_out_upright() {
        let bytes = jpeg_with_orientation(40, 20, 6);
        assert_eq!(info(&bytes).unwrap(), Info { width: 20, height: 40, format: "jpeg".into() });
        let out = run(&bytes, &job(Format::Jpeg)).unwrap();
        assert_eq!((out.width, out.height), (20, 40));
        assert_eq!(dims(&out.bytes), (20, 40));
    }

    #[test]
    fn exact_resize_hits_the_pixels() {
        let mut j = job(Format::Jpeg);
        j.resize = Some(Resize { width: 140, height: 60, mode: Mode::Exact });
        let out = run(&encode(&photo(900, 500), ImageFormat::Png), &j).unwrap();
        assert_eq!(dims(&out.bytes), (140, 60));
    }

    #[test]
    fn fit_resize_keeps_proportions_and_never_enlarges() {
        let mut j = job(Format::Png);
        j.resize = Some(Resize { width: 100, height: 100, mode: Mode::Fit });
        assert_eq!(dims(&run(&encode(&photo(400, 200), ImageFormat::Png), &j).unwrap().bytes), (100, 50));
        assert_eq!(dims(&run(&encode(&photo(40, 20), ImageFormat::Png), &j).unwrap().bytes), (40, 20));
    }

    #[test]
    fn crop_takes_the_chosen_rectangle() {
        let mut j = job(Format::Png);
        j.crop = Some(Rect { x: 10, y: 5, w: 30, h: 40 });
        assert_eq!(dims(&run(&encode(&photo(100, 100), ImageFormat::Png), &j).unwrap().bytes), (30, 40));
    }

    #[test]
    fn transparency_becomes_white_in_a_jpeg() {
        let png = encode(&DynamicImage::ImageRgba8(RgbaImage::from_pixel(8, 8, Rgba([0, 0, 0, 0]))), ImageFormat::Png);
        let out = run(&png, &job(Format::Jpeg)).unwrap();
        let px = image::load_from_memory(&out.bytes).unwrap().to_rgb8().get_pixel(4, 4).0;
        assert!(px.iter().all(|&c| c > 245), "{px:?}");
    }

    #[test]
    fn target_lands_inside_the_range() {
        let mut j = job(Format::Jpeg);
        j.resize = Some(Resize { width: 200, height: 230, mode: Mode::Exact });
        j.target = Some(Target { min_kb: Some(20.0), max_kb: 50.0 });
        let out = run(&encode(&noise(800, 900), ImageFormat::Png), &j).unwrap();
        assert!(out.bytes.len() >= 20 * 1024 && out.bytes.len() <= 50 * 1000, "{}", out.bytes.len());
        assert_eq!(dims(&out.bytes), (200, 230));
    }

    #[test]
    fn tiny_images_are_padded_up_to_the_minimum() {
        let mut j = job(Format::Jpeg);
        j.resize = Some(Resize { width: 140, height: 60, mode: Mode::Exact });
        j.target = Some(Target { min_kb: Some(10.0), max_kb: 20.0 });
        let flat = DynamicImage::ImageRgb8(RgbImage::from_pixel(300, 120, Rgb([250, 250, 250])));
        let out = run(&encode(&flat, ImageFormat::Png), &j).unwrap();
        assert!(out.bytes.len() >= 10 * 1024 && out.bytes.len() <= 20 * 1000, "{}", out.bytes.len());
        assert_eq!(dims(&out.bytes), (140, 60));
    }

    #[test]
    fn free_size_shrinks_when_quality_alone_is_not_enough() {
        let mut j = job(Format::Jpeg);
        j.target = Some(Target { min_kb: None, max_kb: 30.0 });
        let out = run(&encode(&noise(1200, 1200), ImageFormat::Png), &j).unwrap();
        assert!(out.bytes.len() <= 30 * 1000);
        assert!(out.width < 1200);
    }

    #[test]
    fn impossible_targets_say_so() {
        let mut j = job(Format::Jpeg);
        j.resize = Some(Resize { width: 1500, height: 1500, mode: Mode::Exact });
        j.target = Some(Target { min_kb: None, max_kb: 2.0 });
        let err = run(&encode(&noise(1500, 1500), ImageFormat::Png), &j).unwrap_err();
        assert!(err.contains("2 KB"), "{err}");
    }

    #[test]
    fn clean_makes_paper_white_and_keeps_ink_dark() {
        let img = RgbImage::from_fn(60, 30, |x, _| if (28..32).contains(&x) { Rgb([60, 60, 70]) } else { Rgb([190, 185, 175]) });
        let mut j = job(Format::Png);
        j.clean = true;
        let out = image::load_from_memory(&run(&encode(&DynamicImage::ImageRgb8(img), ImageFormat::Png), &j).unwrap().bytes).unwrap().to_rgb8();
        assert_eq!(out.get_pixel(5, 5).0, [255, 255, 255]);
        assert!(out.get_pixel(30, 15).0.iter().all(|&c| c < 90), "{:?}", out.get_pixel(30, 15));
    }

    #[test]
    fn unreadable_files_get_a_plain_error() {
        let err = run(b"not an image", &job(Format::Jpeg)).unwrap_err();
        assert!(err.contains("isn't an image Hexdrop can read"), "{err}");
    }
}
