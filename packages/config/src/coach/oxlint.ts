import type { Diagnostic, Linter } from './core.ts'

type OxlintDiagnostic = Readonly<{
	code?: string
	filename: string
	help?: string
	labels: readonly [
		Readonly<{ span: Readonly<{ column: number; line: number }> }>,
	]
	message: string
	severity: string
}>

const guides: ReadonlyMap<string, string> = new Map([
	['eslint(complexity)', 'complexity'],
	['eslint(eqeqeq)', 'eqeqeq'],
	['eslint(max-depth)', 'max-depth'],
	['eslint(max-lines-per-function)', 'max-lines-per-function'],
	['eslint(max-params)', 'max-params'],
	['eslint(no-duplicate-imports)', 'no-duplicate-imports'],
	['eslint(no-unused-vars)', 'no-unused-vars'],
	['eslint(no-var)', 'no-var'],
	['eslint(no-warning-comments)', 'no-warning-comments'],
	['eslint(prefer-const)', 'prefer-const'],
	['import(no-duplicates)', 'no-duplicate-imports'],
	['max-file-length(max-file-length)', 'max-file-length'],
	['typescript(no-explicit-any)', 'no-explicit-any'],
	['typescript(no-inferrable-types)', 'no-inferrable-types'],
	['typescript(no-non-null-assertion)', 'no-non-null-assertion'],
])

function toDiagnostic({
	code,
	labels: [{ span }],
	...rest
}: OxlintDiagnostic): Diagnostic {
	const guide = code === undefined ? undefined : guides.get(code)
	return { ...rest, code, column: span.column, guide, line: span.line }
}

/**
 * Oxlint, run through `vp lint`. Its codes have the form `plugin(rule)`, as in
 * `eslint(no-unused-vars)`.
 */
export const oxlint: Linter = {
	command: (paths) => [
		'vp',
		'lint',
		'--fix',
		'-f',
		'json',
		'--no-error-on-unmatched-pattern',
		...paths,
	],
	guides,
	parse: (report) =>
		(JSON.parse(report) as { diagnostics: OxlintDiagnostic[] }).diagnostics.map(
			toDiagnostic,
		),
}
