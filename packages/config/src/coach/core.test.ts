import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vite-plus/test'

import { report } from './core.ts'
import { oxlint } from './oxlint.ts'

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
	return report(oxlint.parse(oxlintReport(...diagnostics)), guides)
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
