import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

interface Diagnostic {
	code?: string
	filename: string
	help?: string
	labels: [{ span: { column: number; line: number } }]
	message: string
	severity: string
}

function lint(paths: string[]) {
	const args = [
		'lint',
		'--fix',
		'-f',
		'json',
		'--no-error-on-unmatched-pattern',
	]
	const run = spawnSync('vp', [...args, ...paths], {
		encoding: 'utf8',
		maxBuffer: Infinity,
		shell: process.platform === 'win32',
	})
	try {
		return (JSON.parse(run.stdout) as { diagnostics: Diagnostic[] }).diagnostics
	} catch {
		process.stderr.write(
			`${run.error ?? ''}${run.stdout ?? ''}${run.stderr ?? ''}\n`,
		)
		return process.exit(2)
	}
}

function print(text: string) {
	process.stdout.write(`${text}\n`)
}

function ruleOf({ code }: Diagnostic) {
	return code?.replace(/^([^(]+)\((.*)\)$/, '$1/$2')
}

function format(diagnostic: Diagnostic) {
	const { code, filename, help, labels, message, severity } = diagnostic
	const { column, line } = labels[0].span
	const head = `${filename}:${line}:${column}: ${severity}`
	const codePart = code === undefined ? '' : ` ${code}`
	const helpPart = help === undefined ? '' : ` help: ${help}`
	return `${head}${codePart}: ${message}${helpPart}`
}

const diagnostics = lint(process.argv.slice(2))
const guided = new Set<string | undefined>()
for (const [rule, items] of Map.groupBy(diagnostics, ruleOf)) {
	if (rule === undefined) continue
	const guide = join(import.meta.dirname, 'coaching', `${rule}.md`)
	if (!existsSync(guide)) continue
	guided.add(rule)
	print(`── ${rule} (${items.length}) ──\n${readFileSync(guide, 'utf8')}`)
	items.forEach((item) => print(format(item)))
}
for (const item of diagnostics) {
	if (!guided.has(ruleOf(item))) print(format(item))
}
if (diagnostics.length === 0) print('✅ fix and lint passed')
process.exit(diagnostics.some(({ severity }) => severity === 'error') ? 1 : 0)
