/** A 6 × 4 inch photo print in landscape at 300 dots per inch. */
export const SHEET = { width: 1800, height: 1200, dpi: 300 }
/** A passport-size photo, 3.5 × 4.5 cm, at 300 dpi. */
export const PASSPORT = { width: 413, height: 531 }

export interface Slot { x: number; y: number; width: number; height: number }

/** Eight passport photos in 4 columns and 2 rows, evenly spaced so there's room to cut between them. */
export function sheetSlots(cols = 4, rows = 2): Slot[] {
  const gx = (SHEET.width - cols * PASSPORT.width) / (cols + 1)
  const gy = (SHEET.height - rows * PASSPORT.height) / (rows + 1)
  const slots: Slot[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    slots.push({ x: Math.round(gx + c * (PASSPORT.width + gx)), y: Math.round(gy + r * (PASSPORT.height + gy)), width: PASSPORT.width, height: PASSPORT.height })
  }
  return slots
}
