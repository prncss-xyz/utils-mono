#!/usr/bin/env node
import { join } from 'node:path'

import { coach, declaredPackages } from './core.ts'
import { linters } from './linters.ts'

try {
	process.exitCode = coach(
		process.argv.slice(2),
		linters,
		join(import.meta.dirname, 'coaching'),
		declaredPackages(process.cwd()),
	)
} catch (error) {
	process.stderr.write(`coach: ${String(error)}\n`)
	process.exitCode = 2
}
