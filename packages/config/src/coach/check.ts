#!/usr/bin/env node
import { join } from 'node:path'

import { coach } from './core.ts'
import { linters } from './linters.ts'

process.exit(
	coach(process.argv.slice(2), linters, join(import.meta.dirname, 'coaching')),
)
