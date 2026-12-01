import { vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => cleanup())

// Testing Library only advances fake timers inside waitFor/findBy when a `jest`
// global exists; give it Vitest's equivalent so findBy works under vi.useFakeTimers.
;(globalThis as unknown as { jest: unknown }).jest = { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) }

// Panels animate with Motion; jump straight to the end state in tests.
import { MotionGlobalConfig } from 'motion/react'
MotionGlobalConfig.skipAnimations = true
