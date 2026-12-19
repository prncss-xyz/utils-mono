import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, test, vi } from 'vite-plus/test'

import type { Diagnostic, Linter } from './core.ts'
import { coach, declaredPackages, report } from './core.ts'
import { parseOxlint } from './oxlint.ts'

const guides = join(import.meta.dirname, 'coaching')

function guide(name: string) {
	return readFileSync(join(guides, `${name}.md`), 'utf8')
}

function oxlintReport(...diagnostics: readonly [string, string, number][]) {
	return JSON.stringify({
		diagnostics: diagnostics.map(([code, filename, line]) => ({
			code,
			filename,
			help: 'fix it',
			labels: [{ span: { column: 3, line } }],
			message: `${code} fired`,
			severity: 'warning',
		})),
	})
}

function coachOxlint(...diagnostics: readonly [string, string, number][]) {
	return report(parseOxlint(oxlintReport(...diagnostics)), guides)
}

describe('report', () => {
	test('prints a guide once under its header, then its diagnostics', () => {
		expect(
			coachOxlint(
				['typescript(no-explicit-any)', 'a.ts', 1],
				['typescript(no-explicit-any)', 'b.ts', 2],
			),
		).toEqual({
			status: 1,
			text: [
				`── no-explicit-any (2) ──\n${guide('no-explicit-any')}`,
				'a.ts:1:3: warning typescript(no-explicit-any): typescript(no-explicit-any) fired help: fix it',
				'b.ts:2:3: warning typescript(no-explicit-any): typescript(no-explicit-any) fired help: fix it',
				'',
			].join('\n'),
		})
	})

	test('prints a guide shared by two codes once, above the diagnostics of both', () => {
		expect(
			coachOxlint(
				['import(no-duplicates)', 'a.ts', 1],
				['eslint(no-debugger)', 'a.ts', 2],
				['eslint(no-duplicate-imports)', 'a.ts', 3],
			),
		).toEqual({
			status: 1,
			text: [
				`── no-duplicate-imports (2) ──\n${guide('no-duplicate-imports')}`,
				'a.ts:1:3: warning import(no-duplicates): import(no-duplicates) fired help: fix it',
				'a.ts:3:3: warning eslint(no-duplicate-imports): eslint(no-duplicate-imports) fired help: fix it',
				'a.ts:2:3: warning eslint(no-debugger): eslint(no-debugger) fired help: fix it',
				'',
			].join('\n'),
		})
	})

	test('prints a diagnostic without a guide on its own', () => {
		expect(coachOxlint(['eslint(no-debugger)', 'a.ts', 1])).toEqual({
			status: 1,
			text: 'a.ts:1:3: warning eslint(no-debugger): eslint(no-debugger) fired help: fix it\n',
		})
	})

	test('passes a clean run', () => {
		expect(coachOxlint()).toEqual({
			status: 0,
			text: '✅ fix and lint passed\n',
		})
	})
})

describe('report without a position', () => {
	const unused: Diagnostic = {
		code: 'knip(devDependencies)',
		filename: 'package.json',
		guide: 'unused-dependency',
		message: 'Unused devDependency: left-pad',
		severity: 'error',
	}

	test('prints the file without line and column', () => {
		expect(report([unused], guides)).toEqual({
			status: 1,
			text: [
				`── unused-dependency (1) ──\n${guide('unused-dependency')}`,
				'package.json: error knip(devDependencies): Unused devDependency: left-pad',
				'',
			].join('\n'),
		})
	})

	test('prints the position of a diagnostic that has one', () => {
		expect(
			report([{ ...unused, column: 4, guide: undefined, line: 7 }], guides),
		).toEqual({
			status: 1,
			text: 'package.json:7:4: error knip(devDependencies): Unused devDependency: left-pad\n',
		})
	})
})

describe('declaredPackages', () => {
	const directories: string[] = []

	function project(manifest: object) {
		const directory = mkdtempSync(join(tmpdir(), 'coach-'))
		directories.push(directory)
		writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest))
		return directory
	}

	afterEach(() => {
		for (const directory of directories.splice(0)) {
			rmSync(directory, { force: true, recursive: true })
		}
	})

	it.each([
		'dependencies',
		'devDependencies',
		'optionalDependencies',
		'peerDependencies',
	])('declares a package listed in %s', (field) => {
		expect(declaredPackages(project({ [field]: { knip: '^6' } }))).toEqual(
			new Set(['knip']),
		)
	})

	test('does not declare a package the manifest omits', () => {
		const declared = declaredPackages(
			project({ devDependencies: { 'vite-plus': '^1' }, name: 'knip' }),
		)
		expect(declared.has('knip')).toBe(false)
	})

	test('reads the manifest at or above the directory, the nearest first', () => {
		const root = project({ devDependencies: { knip: '^6' } })
		const nested = join(root, 'packages', 'a')
		mkdirSync(nested, { recursive: true })
		expect(declaredPackages(nested)).toEqual(new Set(['knip']))
		writeFileSync(
			join(nested, 'package.json'),
			JSON.stringify({ devDependencies: { 'vite-plus': '^1' } }),
		)
		expect(declaredPackages(nested)).toEqual(new Set(['vite-plus']))
	})
})

describe('coach', () => {
	function linter(name: string, run: Linter['run']): Linter {
		return { guides: new Map(), package: name, run }
	}

	function captureOutput() {
		const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
		const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
		return {
			stderr: () => stderr.mock.calls.join(''),
			stdout: () => stdout.mock.calls.join(''),
		}
	}

	afterEach(() => {
		vi.restoreAllMocks()
	})

	test('runs only the linters whose package is declared, without formatting when vite-plus is not declared', () => {
		const output = captureOutput()
		const skipped = vi.fn<Linter['run']>(() => ({ diagnostics: [] }))
		const ran = vi.fn<Linter['run']>(() => ({
			diagnostics: [{ filename: 'a.ts', message: 'dead', severity: 'error' }],
		}))
		expect(
			coach(
				['a.ts'],
				[linter('skipped', skipped), linter('ran', ran)],
				guides,
				new Set(['ran']),
			),
		).toBe(1)
		expect(skipped).not.toHaveBeenCalled()
		expect(ran).toHaveBeenCalledWith(['a.ts'])
		expect(output.stdout()).toBe('a.ts: error: dead\n')
	})

	test('combines the diagnostics of every declared linter', () => {
		const output = captureOutput()
		expect(
			coach(
				[],
				[
					linter('first', () => ({
						diagnostics: [
							{ filename: 'a.ts', message: 'one', severity: 'error' },
						],
					})),
					linter('second', () => ({
						diagnostics: [
							{ filename: 'b.ts', message: 'two', severity: 'error' },
						],
					})),
				],
				guides,
				new Set(['first', 'second']),
			),
		).toBe(1)
		expect(output.stdout()).toBe('a.ts: error: one\nb.ts: error: two\n')
	})

	test('stops with status 2 and the reason when a linter fails', () => {
		const output = captureOutput()
		const after = vi.fn<Linter['run']>(() => ({ diagnostics: [] }))
		expect(
			coach(
				[],
				[
					linter('failing', () => ({ failure: 'it broke' })),
					linter('after', after),
				],
				guides,
				new Set(['failing', 'after']),
			),
		).toBe(2)
		expect(output.stderr()).toBe('it broke\n')
		expect(output.stdout()).toBe('')
		expect(after).not.toHaveBeenCalled()
	})

	test('exits with status 3 and runs nothing when no tool is declared', () => {
		const output = captureOutput()
		const run = vi.fn<Linter['run']>(() => ({ diagnostics: [] }))
		expect(coach([], [linter('knip', run)], guides, new Set(['react']))).toBe(3)
		expect(run).not.toHaveBeenCalled()
		expect(output.stderr()).toBe(
			'coach: none of vite-plus, knip is declared in package.json\n',
		)
	})
})
