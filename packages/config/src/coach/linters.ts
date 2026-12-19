import type { Linter } from './core.ts'
import { oxlint } from './oxlint.ts'

/** The linters `coach` runs, in order. */
export const linters: readonly Linter[] = [oxlint]
