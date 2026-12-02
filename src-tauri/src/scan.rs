//! Phone photos of paper → straight, clean pages: a perspective warp from four corners, then a
//! black-and-white (adaptive threshold) or colour (whiter paper) clean-up.

use serde::Deserialize;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
pub struct Point { pub x: f64, pub y: f64 }

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum ScanMode { Bw, Colour }

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanJob {
    /// The page's corners in the (upright) photo, in any order.
    pub corners: [Point; 4],
    pub mode: ScanMode,
    #[serde(default = "default_side")]
    pub max_side: u32,
}

fn default_side() -> u32 { 2200 }

#[derive(Debug)]
pub struct Page { pub jpeg: Vec<u8>, pub width: u32, pub height: u32 }

/// Puts four points in top-left, top-right, bottom-right, bottom-left order, whatever order they came in.
pub fn order_corners(p: [Point; 4]) -> [Point; 4] {
    let cx = p.iter().map(|q| q.x).sum::<f64>() / 4.0;
    let cy = p.iter().map(|q| q.y).sum::<f64>() / 4.0;
    let mut v = p.to_vec();
    // image y points down, so sorting by angle runs top-left → top-right → bottom-right → bottom-left
    v.sort_by(|a, b| (a.y - cy).atan2(a.x - cx).total_cmp(&(b.y - cy).atan2(b.x - cx)));
    [v[0], v[1], v[2], v[3]]
}

/// The 3×3 homography (row-major, h[8] = 1) taking `from[i]` to `to[i]`, or None if degenerate.
pub fn homography(from: [Point; 4], to: [Point; 4]) -> Option<[f64; 9]> {
    let mut a = [[0.0f64; 9]; 8];
    for i in 0..4 {
        let (x, y, u, v) = (from[i].x, from[i].y, to[i].x, to[i].y);
        a[2 * i] = [x, y, 1.0, 0.0, 0.0, 0.0, -x * u, -y * u, u];
        a[2 * i + 1] = [0.0, 0.0, 0.0, x, y, 1.0, -x * v, -y * v, v];
    }
    // Gaussian elimination with partial pivoting on the 8×8 system
    for col in 0..8 {
        let pivot = (col..8).max_by(|&r1, &r2| a[r1][col].abs().total_cmp(&a[r2][col].abs()))?;
        if a[pivot][col].abs() < 1e-10 {
            return None;
        }
        a.swap(col, pivot);
        for r in 0..8 {
            if r != col {
                let f = a[r][col] / a[col][col];
                for c in col..9 {
                    a[r][c] -= f * a[col][c];
                }
            }
        }
    }
    let mut h = [0.0; 9];
    for i in 0..8 {
        h[i] = a[i][8] / a[i][i];
    }
    h[8] = 1.0;
    Some(h)
}

pub(crate) fn apply(h: &[f64; 9], x: f64, y: f64) -> (f64, f64) {
    let w = h[6] * x + h[7] * y + h[8];
    ((h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w)
}

#[cfg(test)]
pub(crate) fn invert(m: &[f64; 9]) -> [f64; 9] {
    let [a, b, c, d, e, f, g, h, i] = *m;
    let det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    [
        (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
        (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
        (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
    ]
}

fn dist(a: Point, b: Point) -> f64 { ((a.x - b.x).powi(2) + (a.y - b.y).powi(2)).sqrt() }

const BAD_CORNERS: &str = "Those corners don't make a page. Drag each one onto a corner of the paper.";

pub fn straighten(bytes: &[u8], job: &ScanJob) -> Result<Page, String> {
    let (img, _) = crate::imaging::decode(bytes)?;
    let src = crate::imaging::flatten(&img);
    let (sw, sh) = (src.width() as f64, src.height() as f64);
    let clamp = |q: Point| Point { x: q.x.clamp(0.0, sw - 1.0), y: q.y.clamp(0.0, sh - 1.0) };
    let [tl, tr, br, bl] = order_corners(job.corners.map(clamp));
    // shoelace area: a sliver or a line isn't a page
    let pts = [tl, tr, br, bl];
    let area = (0..4).map(|i| { let (a, b) = (pts[i], pts[(i + 1) % 4]); a.x * b.y - b.x * a.y }).sum::<f64>().abs() / 2.0;
    if area < sw * sh * 0.01 {
        return Err(BAD_CORNERS.into());
    }
    let w = dist(tl, tr).max(dist(bl, br));
    let h = dist(tl, bl).max(dist(tr, br));
    let s = (job.max_side as f64 / w.max(h)).min(2.0);
    let (ow, oh) = (((w * s).round() as u32).max(1), ((h * s).round() as u32).max(1));
    let rect = [Point { x: 0.0, y: 0.0 }, Point { x: ow as f64, y: 0.0 }, Point { x: ow as f64, y: oh as f64 }, Point { x: 0.0, y: oh as f64 }];
    let map = homography(rect, [tl, tr, br, bl]).ok_or(BAD_CORNERS)?;

    let mut out = image::RgbImage::new(ow, oh);
    for (x, y, px) in out.enumerate_pixels_mut() {
        let (u, v) = apply(&map, x as f64 + 0.5, y as f64 + 0.5);
        *px = bilinear(&src, u - 0.5, v - 0.5);
    }

    let mut jpeg = Vec::new();
    match job.mode {
        ScanMode::Colour => {
            crate::imaging::clean(&mut out);
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 85).encode_image(&out).map_err(|e| e.to_string())?;
        }
        ScanMode::Bw => {
            let bw = threshold(&image::DynamicImage::ImageRgb8(out).to_luma8());
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 88).encode_image(&bw).map_err(|e| e.to_string())?;
        }
    }
    Ok(Page { jpeg, width: ow, height: oh })
}

fn bilinear(img: &image::RgbImage, x: f64, y: f64) -> image::Rgb<u8> {
    let (w, h) = (img.width() as i64, img.height() as i64);
    if x < -1.0 || y < -1.0 || x > w as f64 || y > h as f64 {
        return image::Rgb([255, 255, 255]);
    }
    let (x0, y0) = (x.floor() as i64, y.floor() as i64);
    let (fx, fy) = (x - x0 as f64, y - y0 as f64);
    let at = |xx: i64, yy: i64| img.get_pixel(xx.clamp(0, w - 1) as u32, yy.clamp(0, h - 1) as u32).0;
    let (a, b, c, d) = (at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1));
    let mut o = [0u8; 3];
    for k in 0..3 {
        let top = a[k] as f64 * (1.0 - fx) + b[k] as f64 * fx;
        let bot = c[k] as f64 * (1.0 - fx) + d[k] as f64 * fx;
        o[k] = (top * (1.0 - fy) + bot * fy).round() as u8;
    }
    image::Rgb(o)
}

/// Bradley's adaptive threshold: darker than the local average by 15% is ink, everything else paper.
/// Copes with shadows and uneven light that a single cut-off can't.
fn threshold(g: &image::GrayImage) -> image::GrayImage {
    let (w, h) = (g.width() as usize, g.height() as usize);
    let mut integral = vec![0u64; (w + 1) * (h + 1)];
    for y in 0..h {
        let mut row = 0u64;
        for x in 0..w {
            row += g.get_pixel(x as u32, y as u32).0[0] as u64;
            integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
        }
    }
    let r = (w.min(h) / 16).max(8);
    image::GrayImage::from_fn(w as u32, h as u32, |x, y| {
        let (x, y) = (x as usize, y as usize);
        let (x0, y0, x1, y1) = (x.saturating_sub(r), y.saturating_sub(r), (x + r + 1).min(w), (y + r + 1).min(h));
        let sum = integral[y1 * (w + 1) + x1] + integral[y0 * (w + 1) + x0] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0];
        let mean = sum as f64 / ((x1 - x0) * (y1 - y0)) as f64;
        let v = g.get_pixel(x as u32, y as u32).0[0] as f64;
        image::Luma([if v < mean * 0.85 { 0 } else { 255 }])
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat, Rgb, RgbImage};

    fn p(x: f64, y: f64) -> Point { Point { x, y } }

    /// A dark table with a tilted white page carrying black "text" lines.
    fn photo() -> (Vec<u8>, [Point; 4]) {
        let corners = [p(60.0, 40.0), p(330.0, 60.0), p(310.0, 420.0), p(40.0, 400.0)];
        let h = homography([p(0.0, 0.0), p(1.0, 0.0), p(1.0, 1.0), p(0.0, 1.0)], corners).unwrap();
        let inv = invert(&h);
        let img = RgbImage::from_fn(400, 460, |x, y| {
            let (u, v) = apply(&inv, x as f64, y as f64);
            if (0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v) {
                let line = ((v * 20.0).fract() < 0.15) && (0.1..0.9).contains(&u);
                if line { Rgb([20, 20, 30]) } else { Rgb([200, 196, 188]) }
            } else {
                Rgb([60, 45, 35])
            }
        });
        let mut out = std::io::Cursor::new(Vec::new());
        DynamicImage::ImageRgb8(img).write_to(&mut out, ImageFormat::Png).unwrap();
        (out.into_inner(), corners)
    }

    #[test]
    fn orders_corners_given_in_any_order() {
        let tl = p(10.0, 10.0); let tr = p(100.0, 12.0); let br = p(98.0, 150.0); let bl = p(8.0, 148.0);
        assert_eq!(order_corners([br, tl, bl, tr]), [tl, tr, br, bl]);
    }

    #[test]
    fn homography_maps_the_corners() {
        let from = [p(0.0, 0.0), p(1.0, 0.0), p(1.0, 1.0), p(0.0, 1.0)];
        let to = [p(10.0, 5.0), p(50.0, 8.0), p(45.0, 70.0), p(12.0, 60.0)];
        let h = homography(from, to).unwrap();
        for i in 0..4 {
            let (x, y) = apply(&h, from[i].x, from[i].y);
            assert!((x - to[i].x).abs() < 1e-6 && (y - to[i].y).abs() < 1e-6);
        }
        assert!(homography(from, [p(1.0, 1.0); 4]).is_none());
    }

    #[test]
    fn straightens_to_the_page_proportions() {
        let (bytes, corners) = photo();
        let page = straighten(&bytes, &ScanJob { corners, mode: ScanMode::Colour, max_side: 2200 }).unwrap();
        // the page is about 270 wide and 360 tall in the photo
        let ratio = page.width as f64 / page.height as f64;
        assert!((ratio - 0.75).abs() < 0.04, "{} × {}", page.width, page.height);
        let img = image::load_from_memory(&page.jpeg).unwrap().to_rgb8();
        // no table left at the edges: the corners are paper
        for (x, y) in [(3, 3), (img.width() - 4, 3), (3, img.height() - 4), (img.width() - 4, img.height() - 4)] {
            assert!(img.get_pixel(x, y).0.iter().all(|&c| c > 150), "{:?} at {x},{y}", img.get_pixel(x, y));
        }
    }

    #[test]
    fn black_and_white_gives_crisp_ink_on_white() {
        let (bytes, corners) = photo();
        let page = straighten(&bytes, &ScanJob { corners, mode: ScanMode::Bw, max_side: 2200 }).unwrap();
        let img = image::load_from_memory(&page.jpeg).unwrap().to_luma8();
        let crisp = img.pixels().filter(|p| p.0[0] < 50 || p.0[0] > 205).count();
        assert!(crisp as f64 / img.pixels().len() as f64 > 0.95);
        let white = img.pixels().filter(|p| p.0[0] > 205).count();
        assert!(white as f64 / img.pixels().len() as f64 > 0.6, "paper should be white");
    }

    #[test]
    fn crossed_or_outside_corners_still_make_a_page() {
        let (bytes, _) = photo();
        let corners = [p(500.0, 500.0), p(-20.0, -20.0), p(0.0, 470.0), p(390.0, 0.0)];
        assert!(straighten(&bytes, &ScanJob { corners, mode: ScanMode::Colour, max_side: 800 }).is_ok());
        let line = [p(1.0, 1.0), p(2.0, 2.0), p(3.0, 3.0), p(4.0, 4.0)];
        assert!(straighten(&bytes, &ScanJob { corners: line, mode: ScanMode::Colour, max_side: 800 }).unwrap_err().contains("corners"));
    }
}
