import { useEffect } from 'react'
import { isTauri } from './backend'

/**
 * Blocks screenshots and screen recordings of the window while a private document is on screen
 * (macOS and Windows; Linux has no way to do this). Turned off again when the screen closes.
 */
export function useScreenshotBlock() {
  useEffect(() => {
    if (!isTauri()) return
    const set = (on: boolean) => import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setContentProtected(on)).catch(() => {})
    void set(true)
    return () => { void set(false) }
  }, [])
}
