import type { Diagnostic, Linter, LinterResult } from './core.ts'
import type { Run } from './spawn.ts'
import { describeFailure, exec } from './spawn.ts'

type KnipItem = Readonly<{
	col?: number
	line?: number
	name: string
	namespace?: string
}>

type KnipEntry = KnipItem | readonly [KnipItem, ...KnipItem[]]

type KnipRow = Readonly<{ file: string }> &
	Readonly<Record<string, readonly KnipEntry[]>>

type KnipIssue = Readonly<{
	column?: number
	file: string
	line?: number
	name: string
	type: string
}>

const productionTypes = [
	'files',
	'exports',
	'types',
	'nsExports',
	'nsTypes',
	'enumMembers',
	'namespaceMembers',
] as const

const guides: ReadonlyMap<string, string> = new Map([
	['knip(files)', 'unused-file'],
	['knip(exports)', 'unused-export'],
	['knip(types)', 'unused-export'],
	['knip(nsExports)', 'unused-export'],
	['knip(nsTypes)', 'unused-export'],
	['knip(dependencies)', 'unused-dependency'],
	['knip(devDependencies)', 'unused-dependency'],
	['knip(enumMembers)', 'unused-member'],
	['knip(namespaceMembers)', 'unused-member'],
	...productionTypes.map((type): [string, string] => [
		`knip(production:${type})`,
		'test-only-dead-code',
	]),
])

const labels: ReadonlyMap<string, string> = new Map([
	['binaries', 'Unlisted binary'],
	['catalog', 'Unused catalog entry'],
	['catalogReferences', 'Unresolved catalog reference'],
	['cycles', 'Circular dependency'],
	['dependencies', 'Unused dependency'],
	['devDependencies', 'Unused devDependency'],
	['duplicates', 'Duplicate export'],
	['enumMembers', 'Unused exported enum member'],
	['exports', 'Unused export'],
	['files', 'Unused file'],
	['namespaceMembers', 'Unused exported namespace member'],
	['nsExports', 'Unused export in used namespace'],
	['nsTypes', 'Unused exported type in used namespace'],
	['optionalPeerDependencies', 'Referenced optional peer dependency'],
	['types', 'Unused exported type'],
	['unlisted', 'Unlisted dependency'],
	['unresolved', 'Unresolved import'],
])

function qualifiedName({ name, namespace }: KnipItem) {
	return namespace === undefined ? name : `${namespace}.${name}`
}

function toIssue(file: string, type: string, entry: KnipEntry): KnipIssue {
	if (!('length' in entry)) {
		return {
			column: entry.col,
			file,
			line: entry.line,
			name: qualifiedName(entry),
			type,
		}
	}
	const [first] = entry
	return {
		column: first.col,
		file,
		line: first.line,
		name: entry.map(qualifiedName).join(type === 'cycles' ? ' → ' : ', '),
		type,
	}
}

function issuesOf(report: string) {
	const { issues } = JSON.parse(report) as { issues: readonly KnipRow[] }
	return issues.flatMap(({ file, ...types }) =>
		Object.entries(types)
			.filter(([type]) => type !== 'owners')
			.flatMap(([type, entries]) =>
				entries.map((entry) => toIssue(file, type, entry)),
			),
	)
}

function identity({ file, name, type }: KnipIssue) {
	return JSON.stringify([type, file, name])
}

function toDiagnostic(issue: KnipIssue, production: boolean): Diagnostic {
	const { column, file, line, name, type } = issue
	const code = `knip(${production ? 'production:' : ''}${type})`
	const label = labels.get(type) ?? type
	return {
		code,
		column,
		filename: file,
		guide: guides.get(code),
		line,
		message: production
			? `${label} (used only by tests): ${name}`
			: `${label}: ${name}`,
		severity: 'error',
	}
}

type Read = Readonly<{ issues: KnipIssue[] }> | Readonly<{ failure: string }>

function read(run: Run): Read {
	if (run.status !== 0 && run.status !== 1)
		return { failure: describeFailure(run) }
	try {
		return { issues: issuesOf(run.stdout) }
	} catch {
		return { failure: describeFailure(run) }
	}
}

/**
 * Combines the reports of the regular and the `--production` runs. The regular
 * run is authoritative for every issue type. The production run contributes
 * only dead code, as test-only dead code, unless the regular run reports the
 * same issue. A status other than 0 or 1, or a report that cannot be read, is
 * a failure.
 *
 * @internal
 */
export function combineRuns(regular: Run, production: Run): LinterResult {
	const regularRead = read(regular)
	if ('failure' in regularRead) return { failure: regularRead.failure }
	const productionRead = read(production)
	if ('failure' in productionRead) return { failure: productionRead.failure }
	const known = new Set(regularRead.issues.map(identity))
	const testOnly = productionRead.issues.filter(
		(issue) =>
			(productionTypes as readonly string[]).includes(issue.type) &&
			!known.has(identity(issue)),
	)
	return {
		diagnostics: [
			...regularRead.issues.map((issue) => toDiagnostic(issue, false)),
			...testOnly.map((issue) => toDiagnostic(issue, true)),
		],
	}
}

function runKnip(production: boolean) {
	return exec([
		'knip',
		...(production ? ['--production'] : []),
		'--reporter',
		'json',
		'--no-progress',
		'--cache',
		'--cache-location',
		`node_modules/.cache/knip${production ? '-prod' : ''}`,
	])
}

/**
 * Knip, run twice from the working directory with the consumer's own
 * configuration: as usual, then with `--production`. It always checks the
 * whole project, whatever paths `coach` is given, and never fixes anything.
 * Its codes have the form `knip(issueType)`, as in `knip(exports)`, and
 * `knip(production:issueType)` for test-only dead code.
 */
export const knip: Linter = {
	guides,
	package: 'knip',
	run: () => combineRuns(runKnip(false), runKnip(true)),
}
