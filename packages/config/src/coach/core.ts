import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A diagnostic in the shape `coach` works on, whatever linter reported it.
 * `guide` names the guide in the guides directory, without its `.md`
 * extension; diagnostics without one are printed without coaching text.
 */
export type Diagnostic = Readonly<{
	code?: string
	column: number
	filename: string
	guide?: string
	help?: string
	line: number
	message: string
	severity: string
}>

/**
 * A linter run by `coach`. Its mapper owns everything specific to it: the
 * command, the format of its report and the syntax of its codes.
 */
export type Linter = Readonly<{
	/**
	 * The command, then its arguments, that lints `paths` (the working
	 * directory when empty), applies the fixes it can and prints its report on
	 * stdout.
	 */
	command: (paths: readonly string[]) => readonly [string, ...string[]]
	/** Maps each code the linter reports to the name of its guide. */
	guides: ReadonlyMap<string, string>
	/** Turns the report into diagnostics; throws when it cannot read it. */
	parse: (report: string) => Diagnostic[]
}>

function exec([command, ...args]: readonly [string, ...string[]]) {
	return spawnSync(command, args, {
		encoding: 'utf8',
		maxBuffer: Infinity,
		shell: process.platform === 'win32',
	})
}

function fail({ error, stderr, stdout }: ReturnType<typeof exec>) {
	process.stderr.write(`${error ?? ''}${stdout ?? ''}${stderr ?? ''}\n`)
	return 2
}

function format(diagnostic: Diagnostic) {
	const { code, column, filename, help, line, message, severity } = diagnostic
	const head = `${filename}:${line}:${column}: ${severity}`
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
 * Formats `paths` with `vp fmt`, runs every linter on them, then prints the
 * report. Returns the exit status: 0 when clean, 1 when diagnostics remain, 2
 * when the formatter fails or a linter's report cannot be read.
 */
export function coach(
	paths: readonly string[],
	linters: readonly Linter[],
	guides: string,
) {
	const formatted = exec([
		'vp',
		'fmt',
		'--no-error-on-unmatched-pattern',
		...paths,
	])
	if (formatted.status !== 0) return fail(formatted)
	const diagnostics: Diagnostic[] = []
	for (const linter of linters) {
		const run = exec(linter.command(paths))
		try {
			diagnostics.push(...linter.parse(run.stdout))
		} catch {
			return fail(run)
		}
	}
	const { status, text } = report(diagnostics, guides)
	process.stdout.write(text)
	return status
}
