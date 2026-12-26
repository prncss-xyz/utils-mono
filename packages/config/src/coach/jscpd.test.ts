import { spawnSync } from 'node:child_process'
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'

import { afterEach, describe, expect, it, test } from 'vite-plus/test'

import { interpretRun } from './jscpd.ts'

const block = `export function summarize(items: number[]) {
	const total = items.reduce((sum, item) => sum + item, 0)
	const largest = Math.max(...items)
	const smallest = Math.min(...items)
	const mean = total / items.length
	const spread = largest - smallest
	console.log(total, largest, smallest, mean, spread)
	return { total, largest, smallest, mean, spread }
}
`

const duplicatedLines = 9

function uniqueLines(count: number) {
	return Array.from(
		{ length: count },
		(_, index) => `export const value${index} = ${index}\n`,
	).join('')
}

const duplicatedSources = {
	'src/a.ts': block,
	'src/b.ts': `${uniqueLines(2)}${block}`,
}

const pair =
	'src/a.ts:1:1: error duplicated-code: 1:1-9:2 is duplicated at src/b.ts:3:1-11:2\n'

const guide = readFileSync(
	join(import.meta.dirname, 'coaching', 'duplicated-code.md'),
	'utf8',
)

const directories: string[] = []

afterEach(() => {
	for (const directory of directories.splice(0)) {
		rmSync(directory, { force: true, recursive: true })
	}
})

function project(files: Readonly<Record<string, string>>, name = 'project') {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'coach-')))
	directories.push(root)
	const cwd = join(root, name)
	const temporary = join(root, 'temporary')
	mkdirSync(temporary)
	const manifest = JSON.stringify({ devDependencies: { jscpd: '^5' } })
	for (const [path, content] of Object.entries({
		'package.json': manifest,
		...files,
	})) {
		mkdirSync(dirname(join(cwd, path)), { recursive: true })
		writeFileSync(join(cwd, path), content)
	}
	return { cwd, temporary }
}

function coach(
	{ cwd, temporary }: ReturnType<typeof project>,
	...paths: readonly string[]
) {
	const bin = join(import.meta.dirname, '..', '..', 'node_modules', '.bin')
	const { status, stderr, stdout } = spawnSync(
		process.execPath,
		[join(import.meta.dirname, 'check.ts'), ...paths],
		{
			cwd,
			encoding: 'utf8',
			env: {
				...process.env,
				PATH: [bin, dirname(process.execPath), process.env.PATH].join(
					delimiter,
				),
				NODE_NO_WARNINGS: '1',
				TMPDIR: temporary,
			},
		},
	)
	return { status, stderr, stdout }
}

function duplicated(count: number, ...diagnostics: readonly string[]) {
	return {
		status: 1,
		stderr: '',
		stdout: `── duplicated-code (${count}) ──\n${guide}\n${diagnostics.join('')}`,
	}
}

const clean = { status: 0, stderr: '', stdout: '✅ fix and lint passed\n' }

describe('coach failures', () => {
	test('reports an invalid package.json as a failure', () => {
		const result = coach(project({ 'package.json': '{' }))
		expect(result.status).toBe(2)
		expect(result.stdout).toBe('')
		expect(result.stderr).toMatch(/^coach: SyntaxError: .+\n$/)
	})

	test('reports a failure to create its temporary directory', () => {
		const scanned = project({})
		rmSync(scanned.temporary, { recursive: true })
		const result = coach(scanned)
		expect(result.status).toBe(2)
		expect(result.stdout).toBe('')
		expect(result.stderr).toContain('coach: Error: ENOENT:')
	})
})

function failed(reason: string) {
	return { status: 2, stderr: expect.stringContaining(reason), stdout: '' }
}

describe('jscpd built-in defaults', () => {
	test('report each pair with both locations and one guide', () => {
		expect(
			coach(
				project({
					...duplicatedSources,
					'test/c.test.ts': `${uniqueLines(1)}${block}`,
				}),
			),
		).toEqual(
			duplicated(
				2,
				pair,
				'src/a.ts:1:1: error duplicated-code: 1:1-9:2 is duplicated at test/c.test.ts:2:1-10:2\n',
			),
		)
	})

	it.each([
		['passes exactly 5%', 20 * duplicatedLines, 0],
		['fails just above 5%', 20 * duplicatedLines - 1, 1],
	])('%s of duplicated lines', (_, lines, status) => {
		expect(
			coach(
				project({
					'src/a.ts': block,
					'src/b.ts': `${uniqueLines(lines - 2 * duplicatedLines)}${block}`,
				}),
			).status,
		).toBe(status)
	})

	it.each([
		['dependencies', 'packages/a/node_modules/b/index.ts'],
		['build outputs', 'packages/a/dist/index.ts'],
		['generated files', 'src/b.gen.ts'],
	])('leave out %s', (_, path) => {
		expect(coach(project({ 'src/a.ts': block, [path]: block }))).toEqual(clean)
	})

	it.each([
		['package-lock.json', '{ "a": 1 }'],
		['pnpm-lock.yaml', 'a: 1'],
	])('leave out the lockfile %s', (file, line) => {
		const content = `${line}\n`.repeat(40)
		expect(
			coach(project({ [`a/${file}`]: content, [`b/${file}`]: content })),
		).toEqual(clean)
	})

	test('honor gitignore', () => {
		const ignoring = project({
			...duplicatedSources,
			'.gitignore': 'b.ts\n',
		})
		mkdirSync(join(ignoring.cwd, '.git'))
		expect(coach(ignoring)).toEqual(clean)
	})

	test('match below the project, not the directories above it', () => {
		expect(coach(project(duplicatedSources, 'dist/project'))).toEqual(
			duplicated(1, pair),
		)
	})

	test('scan the whole project when given paths', () => {
		expect(coach(project(duplicatedSources), 'src/a.ts')).toEqual(
			duplicated(1, pair),
		)
	})
})

describe('jscpd local configuration', () => {
	const generated = {
		'src/a.ts': block,
		'src/b.gen.ts': `${uniqueLines(2)}${block}`,
	}

	it.each([
		['.jscpd.json', { threshold: 5 }],
		['.config/jscpd.json', { threshold: 5 }],
		['.config/.jscpd.json', { threshold: 5 }],
		[
			'package.json',
			{ devDependencies: { jscpd: '^5' }, jscpd: { threshold: 5 } },
		],
	])('in %s replaces the default ignore patterns', (file, config) => {
		expect(
			coach(project({ ...generated, [file]: JSON.stringify(config) })),
		).toEqual(duplicated(1, pair.replace('b.ts', 'b.gen.ts')))
	})

	test('replaces the default threshold, even by none', () => {
		expect(
			coach(project({ ...duplicatedSources, '.jscpd.json': '{}' })),
		).toEqual(clean)
	})

	test('follows the native precedence', () => {
		expect(
			coach(
				project({
					...duplicatedSources,
					'.config/jscpd.json': '{ "threshold": 5 }',
					'.jscpd.json': '{ "threshold": 50 }',
				}),
			),
		).toEqual(clean)
	})

	it.each([
		['passes when equal to', 45, 0],
		['fails just below', 44.9999, 1],
	])('threshold %s the unrounded percentage', (_, threshold, status) => {
		expect(
			coach(
				project({
					...duplicatedSources,
					'.jscpd.json': JSON.stringify({ threshold }),
				}),
			).status,
		).toBe(status)
	})

	const linked = {
		'.jscpd.json': JSON.stringify({
			ignore: ['**/dist/**'],
			path: ['src'],
			threshold: 5,
		}),
		'dist/real/a.ts': block,
		'dist/real/b.ts': `${uniqueLines(2)}${block}`,
	}

	test('follows a symlinked scan path into an ignored folder, as jscpd does', () => {
		const scanned = project(linked)
		symlinkSync(join('dist', 'real'), join(scanned.cwd, 'src'))
		expect(coach(scanned)).toEqual(
			duplicated(1, pair.replaceAll('src/', 'dist/real/')),
		)
	})

	test('ignores a symlinked scan path by its own name, as jscpd does', () => {
		const scanned = project({
			'.jscpd.json': JSON.stringify({
				ignore: ['**/node_modules/**'],
				path: ['node_modules/lib'],
				threshold: 5,
			}),
			'node_modules/.keep': '',
			'packages/lib/a.ts': block,
			'packages/lib/b.ts': block,
		})
		symlinkSync(
			join('..', 'packages', 'lib'),
			join(scanned.cwd, 'node_modules', 'lib'),
		)
		expect(coach(scanned)).toEqual(clean)
	})

	it.each([
		['several scan paths', ['a', 'b'], 'a', 'b', {}, {}],
		[
			'a scan path outside the working directory',
			['../shared %20#'],
			'../shared %20#',
			'../shared %20#',
			{},
			{},
		],
		[
			'scan paths inside and outside the working directory',
			['src', '../shared'],
			'src',
			'../shared',
			{},
			{},
		],
		['absolute reports', ['src'], 'src', 'src', { absolute: true }, {}],
		[
			'SARIF paths from a git root above the working directory',
			['src'],
			'src',
			'src',
			{ gitRoot: true },
			{ '../.git/HEAD': '' },
		],
		[
			'a colon in a folder below the scan path',
			['src'],
			'src/ab:cd',
			'src/ab:cd',
			{},
			{},
		],
	])(
		'locates each pair once with %s',
		(_, path, first, second, config, files) => {
			expect(
				coach(
					project({
						...files,
						'.jscpd.json': JSON.stringify({ ...config, path, threshold: 5 }),
						[`${first}/a.ts`]: block,
						[`${second}/b.ts`]: `${uniqueLines(2)}${block}`,
					}),
				),
			).toEqual(
				duplicated(
					1,
					pair.replace('src/a', `${first}/a`).replace('src/b', `${second}/b`),
				),
			)
		},
	)

	test('locates files with a colon in their name', () => {
		expect(
			coach(
				project({
					'.jscpd.json': '{ "threshold": 5 }',
					'src/ab:a.ts': block,
					'src/ab:b.ts': `${uniqueLines(2)}${block}`,
				}),
			),
		).toEqual(
			duplicated(
				1,
				pair.replace('src/a', 'src/ab:a').replace('src/b', 'src/ab:b'),
			),
		)
	})

	it.each([
		['.jscpd.json', '{ "threshold": 5, "unknown": 1 }'],
		['.jscpd.json', '{ "threshold": 5, "invalid value for \'x\'": 1 }'],
		[
			'package.json',
			'{ "devDependencies": { "jscpd": "^5" }, "jscpd": { "threshold": 5, "unknown": 1 } }',
		],
	])('ignores an unknown field in %s: %s', (file, config) => {
		expect(coach(project({ ...duplicatedSources, [file]: config }))).toEqual(
			duplicated(1, pair),
		)
	})

	test('takes no problem from the names of skipped files', () => {
		expect(
			coach(
				project({
					'.jscpd.json': '{ "maxSize": "1kb", "threshold": 5 }',
					'src/a.ts': block,
					'src/x\nconfig file .jscpd.json: y.ts': uniqueLines(100),
				}),
			),
		).toEqual(clean)
	})

	test('cannot redirect the report', () => {
		const redirecting = project({
			...duplicatedSources,
			'.jscpd.json': JSON.stringify({
				output: 'reports',
				reportName: 'other',
				reporters: ['html'],
				threshold: 5,
			}),
		})
		expect(coach(redirecting)).toEqual(duplicated(1, pair))
		expect(readdirSync(redirecting.cwd)).not.toContain('reports')
	})
})

describe('jscpd failure', () => {
	it.each([
		[
			'a broken file it passes over',
			{ '.jscpd.json': '{', '.config/jscpd.json': '{ "threshold": 5 }' },
			'config file .jscpd.json line 1',
		],
		[
			'a broken file it passes over for package.json',
			{
				'.config/jscpd.json': '{',
				'package.json':
					'{ "devDependencies": { "jscpd": "^5" }, "jscpd": { "threshold": 50 } }',
			},
			'config file .config/jscpd.json line 1',
		],
		[
			'a value of the wrong type',
			{ '.jscpd.json': '{ "threshold": "abc" }' },
			"invalid value for 'threshold'",
		],
		[
			'a nested value of the wrong type',
			{
				'.jscpd.json': '{ "semantic": { "threshold": "x" }, "threshold": 50 }',
			},
			"invalid value for 'semantic'",
		],
		[
			'a value of the wrong type in package.json',
			{
				'package.json':
					'{ "devDependencies": { "jscpd": "^5" }, "jscpd": { "threshold": "abc" } }',
			},
			"config file package.json: invalid value for 'threshold'",
		],
		[
			'a list as configuration',
			{ '.jscpd.json': '[]' },
			'ignores a configuration that is a list',
		],
		[
			'a list as configuration in package.json',
			{
				'package.json': '{ "devDependencies": { "jscpd": "^5" }, "jscpd": [] }',
			},
			'ignores a configuration that is a list',
		],
	])('is reported on %s', (_, files, reason) => {
		expect(coach(project({ ...duplicatedSources, ...files }))).toEqual(
			failed(reason),
		)
	})

	it.each([
		['a malformed configuration', '{', 'config file .jscpd.json'],
		[
			'an empty scan the configuration rejects',
			'{ "failOnEmpty": true, "format": ["python"] }',
			'(--fail-on-empty)',
		],
		[
			'an empty scan the configuration rejects over the threshold',
			'{ "failOnEmpty": true, "format": ["python"], "threshold": -1 }',
			'(--fail-on-empty)',
		],
		[
			'new clones over the threshold',
			'{ "baseline": "baseline.json", "failOnNewClones": 0, "threshold": 5 }',
			'1 new clones not in the baseline',
		],
		[
			'new clones below the threshold',
			'{ "baseline": "baseline.json", "failOnNewClones": 0, "threshold": 50 }',
			'1 new clones not in the baseline',
		],
		[
			'an exit code for clones below the threshold',
			'{ "exitCode": 1, "threshold": 50 }',
			'failed with exit status 1',
		],
		[
			'an exceeded threshold without a duplicate',
			'{ "format": ["python"], "threshold": -1 }',
			'exceeded its threshold without reporting a duplicate',
		],
		[
			'a mode that writes no clone report',
			'{ "deadCode": true }',
			'did not write a readable report',
		],
	])('is reported on %s', (_, config, reason) => {
		expect(
			coach(
				project({
					...duplicatedSources,
					'.jscpd.json': config,
					'baseline.json': '{ "fingerprints": {}, "version": 2 }',
				}),
			),
		).toEqual(failed(reason))
	})

	it.each([
		['is not JSON', { json: '{', sarif: '{' }],
		['has another shape', { json: '{}', sarif: '{}' }],
		['is missing its SARIF half', { json: '{ "duplicates": [] }', sarif: '' }],
	])('is reported when the report %s', (_, reports) => {
		expect(
			interpretRun({ status: 0, stderr: '', stdout: '' }, reports),
		).toEqual({
			failure: expect.stringContaining('did not write a readable report'),
		})
	})

	test('is reported when jscpd cannot be spawned', () => {
		expect(
			interpretRun(
				{
					error: new Error('spawn jscpd ENOENT'),
					status: null,
					stderr: '',
					stdout: '',
				},
				{ json: '', sarif: '' },
			),
		).toEqual({ failure: expect.stringContaining('spawn jscpd ENOENT') })
	})
})

it.each([
	['an exceeded threshold', '{ "threshold": 5 }', 1],
	['a clean run', '{ "threshold": 50 }', 0],
	['a failure', '{', 2],
])('jscpd leaves no report behind after %s', (_, config, status) => {
	const scanned = project({ ...duplicatedSources, '.jscpd.json': config })
	expect(coach(scanned).status).toBe(status)
	expect(readdirSync(scanned.temporary)).toEqual([])
})
