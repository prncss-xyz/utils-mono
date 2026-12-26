import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

import type { Diagnostic, Linter, LinterResult } from './core.ts'
import type { Run } from './spawn.ts'
import { describeFailure, exec } from './spawn.ts'

type Location = Readonly<{ column: number; line: number }>

type Occurrence = Readonly<{
	endLoc: Location
	name: string
	startLoc: Location
}>

type Duplicate = Readonly<{ firstFile: Occurrence; secondFile: Occurrence }>

type SarifLocation = Readonly<{
	physicalLocation: Readonly<{
		artifactLocation: Readonly<{ uri: string; uriBaseId?: string }>
	}>
}>

type SarifResult = Readonly<{
	locations: readonly [SarifLocation]
	relatedLocations: readonly [SarifLocation]
}>

type SarifRun = Readonly<{
	originalUriBaseIds?: Readonly<Record<string, Readonly<{ uri: string }>>>
	results: readonly SarifResult[]
}>

type Reports = Readonly<{ json: string; sarif: string }>

const duplicatedCode = 'duplicated-code'

const configFiles = [
	'.jscpd.json',
	'.config/jscpd.json',
	'.config/.jscpd.json',
] as const

const defaultThreshold = 5

const defaultIgnore = [
	'**/node_modules/**',
	'**/dist/**',
	'**/build/**',
	'**/coverage/**',
	'**/storybook-static/**',
	'**/*.gen.*',
	'**/*.generated.*',
	'**/*.min.*',
	'**/npm-shrinkwrap.json',
	'**/package-lock.json',
	'**/pnpm-lock.yaml',
] as const

/**
 * The arguments used in the absence of a local configuration. The explicit
 * `.` keeps the walked paths relative: without a path, jscpd matches the
 * ignore patterns against absolute paths, so a project below a directory named
 * `dist` would be ignored whole.
 */
const defaultArguments = [
	'--threshold',
	`${defaultThreshold}`,
	'--ignore',
	defaultIgnore.join(','),
	'.',
] as const

const reportName = 'jscpd-report'

const thresholdError = 'ERROR: jscpd found too many duplicates '

const configProblem = /^config file [^:]+: (?!unknown field ')/m

const folderUriScheme = /^file:(\/\/\/(?=[a-z]:)|\/\/(?=\/))?/i

function localConfig() {
	const file = configFiles.find((candidate) => existsSync(candidate))
	if (file !== undefined) return file
	return existsSync('package.json') &&
		'jscpd' in JSON.parse(readFileSync('package.json', 'utf8'))
		? 'package.json'
		: undefined
}

function isList(config: string) {
	const content = JSON.parse(readFileSync(config, 'utf8'))
	return Array.isArray(config === 'package.json' ? content.jscpd : content)
}

function readReport(output: string, extension: keyof Reports) {
	const file = join(output, `${reportName}.${extension}`)
	return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

function formatRange({ endLoc, startLoc }: Occurrence) {
	return `${startLoc.line}:${startLoc.column + 1}-${endLoc.line}:${endLoc.column + 1}`
}

/**
 * The path, from the working directory, of the file the JSON report names
 * relative to its scan path. The SARIF report gives the folder above that
 * name, but cuts some names short at a colon.
 */
function locate(
	{ name }: Occurrence,
	{ physicalLocation }: SarifLocation,
	bases: SarifRun['originalUriBaseIds'],
) {
	const { uri, uriBaseId } = physicalLocation.artifactLocation
	const written = uri.endsWith(name)
		? name
		: name.slice(0, name.lastIndexOf(':'))
	const base = uriBaseId === undefined ? { uri: '' } : bases?.[uriBaseId]
	assert(base !== undefined)
	const folder = uri.slice(0, uri.length - written.length)
	return relative(
		process.cwd(),
		resolve(base.uri.replace(folderUriScheme, ''), folder, name),
	)
}

function toDiagnostics(
	duplicates: readonly Duplicate[],
	{ originalUriBaseIds, results }: SarifRun,
) {
	return duplicates.map(({ firstFile, secondFile }, index): Diagnostic => {
		const result = results[index]
		assert(result !== undefined)
		const { locations, relatedLocations } = result
		const counterpart = locate(
			secondFile,
			relatedLocations[0],
			originalUriBaseIds,
		)
		return {
			code: duplicatedCode,
			column: firstFile.startLoc.column + 1,
			filename: locate(firstFile, locations[0], originalUriBaseIds),
			guide: duplicatedCode,
			line: firstFile.startLoc.line,
			message: `${formatRange(firstFile)} is duplicated at ${counterpart}:${formatRange(secondFile)}`,
			severity: 'error',
		}
	})
}

/**
 * Whether the threshold is the only reason the run failed. jscpd exits with
 * status 1 for every failure, and once its reports are written it prints one
 * `ERROR: ` line for each reason.
 */
function exceedsOnlyThreshold({ status, stderr }: Run) {
	if (status !== 1) return false
	const [error, ...others] = stderr
		.split('\n')
		.filter((line) => line.startsWith('ERROR: '))
	return (
		error !== undefined &&
		others.length === 0 &&
		error.startsWith(thresholdError)
	)
}

/**
 * Whether jscpd could not use all of its configuration. It says so before its
 * first warning, and only warnings name the scanned files.
 */
function hasConfigProblem({ stderr }: Run) {
	const [diagnostics] = stderr.split(/^Warning: /m)
	assert(diagnostics !== undefined)
	return configProblem.test(diagnostics)
}

function fail(reason: string, run: Run): LinterResult {
	return { failure: `jscpd ${reason}\n${describeFailure(run)}` }
}

/**
 * Combines the outcome of a jscpd run with its reports: a diagnostic for each
 * reported pair when the run failed only for exceeding the threshold, and none
 * when it succeeded. Any other outcome is a failure, as are a problem in the
 * configuration and a report that cannot be read.
 *
 * @internal
 */
export function interpretRun(run: Run, reports: Reports): LinterResult {
	const exceeded = exceedsOnlyThreshold(run)
	if (run.status !== 0 && !exceeded) {
		return fail(`failed with exit status ${run.status}`, run)
	}
	if (hasConfigProblem(run)) {
		return fail('could not use all of its configuration', run)
	}
	try {
		const { duplicates } = JSON.parse(reports.json) as {
			duplicates: readonly Duplicate[]
		}
		const { runs } = JSON.parse(reports.sarif) as { runs: readonly [SarifRun] }
		const diagnostics = toDiagnostics(duplicates, runs[0])
		if (!exceeded) return { diagnostics: [] }
		return diagnostics.length === 0
			? fail('exceeded its threshold without reporting a duplicate', run)
			: { diagnostics }
	} catch {
		return fail('did not write a readable report', run)
	}
}

/**
 * jscpd, run from the working directory with the consumer's own configuration,
 * or with built-in defaults when there is none. It always checks the whole
 * configured project, whatever paths `coach` is given, and never fixes
 * anything. It reports every pair jscpd lists, under the code
 * `duplicated-code`, only when the duplication threshold is exceeded.
 */
export const jscpd: Linter = {
	guides: new Map([[duplicatedCode, duplicatedCode]]),
	package: 'jscpd',
	run() {
		const output = mkdtempSync(join(tmpdir(), 'coach-jscpd-'))
		try {
			const config = localConfig()
			const run = exec([
				'jscpd',
				'--reporters',
				'json,sarif',
				'--output',
				output,
				'--report-name',
				reportName,
				...(config === undefined ? defaultArguments : []),
			])
			const result = interpretRun(run, {
				json: readReport(output, 'json'),
				sarif: readReport(output, 'sarif'),
			})
			if ('diagnostics' in result && config !== undefined && isList(config)) {
				return fail('ignores a configuration that is a list', run)
			}
			return result
		} finally {
			rmSync(output, { recursive: true })
		}
	},
}
