#!/usr/bin/env node
import assert from 'node:assert/strict'
import { relative, resolve } from 'node:path'

import {
	isBoxUpToDate,
	loadBoxConfig,
	renderBox,
	writeBox,
} from './generate.ts'

const args = process.argv.slice(2)
const check = args.includes('--check')
const [configPath, ...extra] = args.filter((arg) => arg !== '--check')
assert(
	configPath !== undefined && !configPath.startsWith('-') && extra.length === 0,
	'usage: gen-box <config> [--check]',
)

const absoluteConfigPath = resolve(configPath)
const generated = renderBox(
	await loadBoxConfig(absoluteConfigPath),
	absoluteConfigPath,
)
const output = relative(process.cwd(), generated.outputPath)
if (check) {
	if (isBoxUpToDate(generated)) {
		process.stdout.write(`${output} is up to date\n`)
	} else {
		process.stderr.write(
			`${output} does not match its Box config; regenerate it\n`,
		)
		process.exitCode = 1
	}
} else {
	writeBox(generated)
	process.stdout.write(`wrote ${output}\n`)
}
