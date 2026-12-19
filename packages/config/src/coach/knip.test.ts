import { describe, expect, it, test } from 'vite-plus/test'

import { combineRuns } from './knip.ts'
import type { Run } from './spawn.ts'

type Row = Readonly<{ file: string }> & Readonly<Record<string, unknown>>

function knipRun(rows: readonly Row[], status = 1): Run {
	return { status, stderr: '', stdout: JSON.stringify({ issues: rows }) }
}

function diagnostics(regular: Run, production: Run) {
	const result = combineRuns(regular, production)
	expect(result).toHaveProperty('diagnostics')
	return 'diagnostics' in result ? result.diagnostics : []
}

const clean = knipRun([], 0)

describe('knip regular run', () => {
	test('maps each issue to a diagnostic with its position', () => {
		expect(
			diagnostics(
				knipRun([
					{
						exports: [{ col: 14, line: 3, name: 'dead', pos: 40 }],
						file: 'src/a.ts',
						files: [],
					},
				]),
				clean,
			),
		).toEqual([
			{
				code: 'knip(exports)',
				column: 14,
				filename: 'src/a.ts',
				guide: 'unused-export',
				line: 3,
				message: 'Unused export: dead',
				severity: 'error',
			},
		])
	})

	test('maps an issue without a position to a diagnostic without one', () => {
		expect(
			diagnostics(
				knipRun([
					{
						devDependencies: [{ name: 'left-pad' }],
						file: 'package.json',
					},
					{ file: 'src/orphan.ts', files: [{ name: 'src/orphan.ts' }] },
				]),
				clean,
			),
		).toEqual([
			{
				code: 'knip(devDependencies)',
				filename: 'package.json',
				guide: 'unused-dependency',
				message: 'Unused devDependency: left-pad',
				severity: 'error',
			},
			{
				code: 'knip(files)',
				filename: 'src/orphan.ts',
				guide: 'unused-file',
				message: 'Unused file: src/orphan.ts',
				severity: 'error',
			},
		])
	})

	test('qualifies a member with its namespace', () => {
		expect(
			diagnostics(
				knipRun([
					{
						enumMembers: [{ col: 3, line: 2, name: 'B', namespace: 'Color' }],
						file: 'src/color.ts',
					},
				]),
				clean,
			),
		).toEqual([
			expect.objectContaining({
				guide: 'unused-member',
				message: 'Unused exported enum member: Color.B',
			}),
		])
	})

	test('joins the symbols of an issue that spans several', () => {
		expect(
			diagnostics(
				knipRun([
					{
						cycles: [
							[
								{ col: 1, line: 1, name: 'a' },
								{ col: 1, line: 2, name: 'b' },
							],
						],
						file: 'src/a.ts',
					},
				]),
				clean,
			),
		).toEqual([
			{
				code: 'knip(cycles)',
				column: 1,
				filename: 'src/a.ts',
				guide: undefined,
				line: 1,
				message: 'Circular dependency: a → b',
				severity: 'error',
			},
		])
	})

	test('reports an issue type without a guide, and ignores owners', () => {
		expect(
			diagnostics(
				knipRun([
					{
						file: 'src/a.ts',
						owners: [{ name: '@team' }],
						unresolved: [{ col: 8, line: 1, name: './missing.ts' }],
					},
				]),
				clean,
			),
		).toEqual([
			expect.objectContaining({
				code: 'knip(unresolved)',
				guide: undefined,
				message: 'Unresolved import: ./missing.ts',
			}),
		])
	})

	it.each([
		['a status of 0', 0],
		['a status of 1', 1],
	])('accepts %s', (_, status) => {
		expect(diagnostics(knipRun([], status), clean)).toEqual([])
	})
})

describe('knip production run', () => {
	function exported(file: string, name: string) {
		return { exports: [{ col: 14, line: 3, name }], file }
	}

	test('reports what only the production run finds as test-only dead code', () => {
		expect(
			diagnostics(
				clean,
				knipRun([
					exported('src/a.ts', 'helper'),
					{ file: 'src/b.ts', files: [{ name: 'src/b.ts' }] },
				]),
			),
		).toEqual([
			{
				code: 'knip(production:exports)',
				column: 14,
				filename: 'src/a.ts',
				guide: 'test-only-dead-code',
				line: 3,
				message: 'Unused export (used only by tests): helper',
				severity: 'error',
			},
			{
				code: 'knip(production:files)',
				filename: 'src/b.ts',
				guide: 'test-only-dead-code',
				message: 'Unused file (used only by tests): src/b.ts',
				severity: 'error',
			},
		])
	})

	test('drops an issue the regular run reports too', () => {
		const row = exported('src/a.ts', 'dead')
		expect(
			diagnostics(knipRun([row]), knipRun([row])).map(({ code }) => code),
		).toEqual(['knip(exports)'])
	})

	test('keeps an issue of the same type and name in another file', () => {
		expect(
			diagnostics(
				knipRun([exported('src/a.ts', 'dead')]),
				knipRun([exported('src/b.ts', 'dead')]),
			).map(({ code, filename }) => [code, filename]),
		).toEqual([
			['knip(exports)', 'src/a.ts'],
			['knip(production:exports)', 'src/b.ts'],
		])
	})

	test('ignores the issue types it does not contribute', () => {
		expect(
			diagnostics(
				clean,
				knipRun([
					{
						devDependencies: [{ name: 'vitest' }],
						file: 'package.json',
						unlisted: [{ col: 1, line: 1, name: 'lodash' }],
					},
				]),
			),
		).toEqual([])
	})
})

describe('knip failure', () => {
	const unreadable: Run = { status: 0, stderr: '', stdout: 'not json' }
	function failed(status: number | null, stderr: string): Run {
		return {
			error: status === null ? new Error('spawn knip ENOENT') : undefined,
			status,
			stderr,
			stdout: '',
		}
	}

	it.each([
		['a status above 1 in the regular run', failed(2, 'boom'), clean, 'boom'],
		[
			'a status above 1 in the production run',
			clean,
			failed(2, 'boom'),
			'boom',
		],
		['a spawn error', failed(null, ''), clean, 'Error: spawn knip ENOENT'],
		['unreadable regular output', unreadable, clean, 'not json'],
		['unreadable production output', clean, unreadable, 'not json'],
	])('is a failure on %s', (_, regular, production, reason) => {
		expect(combineRuns(regular, production)).toEqual({
			failure: expect.stringContaining(reason),
		})
	})
})
