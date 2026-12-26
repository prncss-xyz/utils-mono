import type { Linter } from './core.ts'
import { jscpd } from './jscpd.ts'
import { knip } from './knip.ts'
import { oxlint } from './oxlint.ts'

/** The linters `coach` runs, in order. */
export const linters: readonly Linter[] = [oxlint, knip, jscpd]
