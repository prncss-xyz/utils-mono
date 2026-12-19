import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { describeFailure, exec, vitePlusPackage } from './spawn.ts'

/**
 * A diagnostic in the shape `coach` works on, whatever linter reported it.
 * `guide` names the guide in the guides directory, without its `.md`
 * extension; diagnostics without one are printed without coaching text.
 * `line` and `column` are both given or both absent: file-level and
 * dependency issues have no position.
 */
export type Diagnostic = Readonly<{
	code?: string
	column?: number
	filename: string
	guide?: string
	help?: string
	line?: number
	message: string
	severity: string
}>

/** What a linter's run produces: the diagnostics, or why it failed. */
export type LinterResult =
	| Readonly<{ diagnostics: readonly Diagnostic[] }>
	| Readonly<{ failure: string }>

/**
 * A linter run by `coach`. Its mapper owns everything specific to it: the
 * commands it spawns, the format of their reports and the syntax of its codes.
 */
export type Linter = Readonly<{
	/** Maps each code the linter reports to the name of its guide. */
	guides: ReadonlyMap<string, string>
	/**
	 * The package that provides the linter: `coach` runs the linter only when
	 * the consuming repo declares it.
	 */
	package: string
	/**
	 * Lints `paths` (the working directory when empty), applies the fixes it
	 * can and returns its diagnostics, or the reason it failed.
	 */
	run: (paths: readonly string[]) => LinterResult
}>

const dependencyFields = [
	'dependencies',
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
] as const

function nearestManifest(directory: string): string | undefined {
	const file = join(directory, 'package.json')
	if (existsSync(file)) return file
	const parent = dirname(directory)
	return parent === directory ? undefined : nearestManifest(parent)
}

/**
 * The names of the packages declared as dependencies, of any kind, by the
 * `package.json` nearest to `directory`, at or above it. Empty when there is
 * none.
 */
export function declaredPackages(directory: string): ReadonlySet<string> {
	const file = nearestManifest(directory)
	if (file === undefined) return new Set()
	const manifest = JSON.parse(readFileSync(file, 'utf8')) as Partial<
		Record<(typeof dependencyFields)[number], Record<string, string>>
	>
	return new Set(
		dependencyFields.flatMap((field) => Object.keys(manifest[field] ?? {})),
	)
}

function fail(message: string) {
	process.stderr.write(`${message}\n`)
	return 2
}

function format(diagnostic: Diagnostic) {
	const { code, column, filename, help, line, message, severity } = diagnostic
	const position =
		line === undefined || column === undefined ? '' : `:${line}:${column}`
	const head = `${filename}${position}: ${severity}`
	const codePart = code === undefined ? '' : ` ${code}`
	const helpPart = help === undefined ? '' : ` help: ${help}`
	return `${head}${codePart}: ${message}${helpPart}`
}

/**
 * Renders `diagnostics`: each guide read from the `guides` directory, once,
 * under a header naming it with its occurrence count, above its diagnostics,
 * then the diagnostics without a guide. `status` is 1 when any diagnostic
 * remains, warnings included, and 0 otherwise.
 *
 * @internal
 */
export function report(diagnostics: readonly Diagnostic[], guides: string) {
	const lines: string[] = []
	const guided = Map.groupBy(
		diagnostics.filter(({ guide }) => guide !== undefined),
		({ guide }) => guide,
	)
	for (const [guide, items] of guided) {
		const text = readFileSync(join(guides, `${guide}.md`), 'utf8')
		lines.push(
			`── ${guide} (${items.length}) ──\n${text}`,
			...items.map(format),
		)
	}
	for (const item of diagnostics) {
		if (item.guide === undefined) lines.push(format(item))
	}
	if (diagnostics.length === 0) lines.push('✅ fix and lint passed')
	const text = lines.map((line) => `${line}\n`).join('')
	return { status: diagnostics.length === 0 ? 0 : 1, text }
}

/**
 * Runs the tools the consuming repo declares in `declared`, then prints the
 * report. `vp fmt` runs on `paths` when `vite-plus` is declared, then each
 * linter whose package is declared, in order, with its fixes applied. Tools
 * that are not declared are skipped without a mention. Returns the exit
 * status: 0 when clean, 1 when diagnostics remain, 2 when a tool fails or its
 * report cannot be read, and 3 when no tool is declared.
 */
export function coach(
	paths: readonly string[],
	linters: readonly Linter[],
	guides: string,
	declared: ReadonlySet<string>,
) {
	const formats = declared.has(vitePlusPackage)
	const active = linters.filter((linter) => declared.has(linter.package))
	if (!formats && active.length === 0) {
		const known = new Set([
			vitePlusPackage,
			...linters.map((linter) => linter.package),
		])
		process.stderr.write(
			`coach: none of ${[...known].join(', ')} is declared in package.json\n`,
		)
		return 3
	}
	if (formats) {
		const formatted = exec([
			'vp',
			'fmt',
			'--no-error-on-unmatched-pattern',
			...paths,
		])
		if (formatted.status !== 0) return fail(describeFailure(formatted))
	}
	const diagnostics: Diagnostic[] = []
	for (const linter of active) {
		const result = linter.run(paths)
		if ('failure' in result) return fail(result.failure)
		diagnostics.push(...result.diagnostics)
	}
	const { status, text } = report(diagnostics, guides)
	process.stdout.write(text)
	return status
}
