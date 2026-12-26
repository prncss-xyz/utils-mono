import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import type { ConfigManifest } from '../src/manifest.ts'

type PublishedManifest = ConfigManifest & {
	dependencies?: Record<string, string>
	exports: Record<string, string>
}

type PackResult = {
	filename: string
	files: { path: string }[]
}

type Diagnostic = {
	code: string
	filename: string
}

const packageDir = fileURLToPath(new URL('..', import.meta.url))
const work = realpathSync(mkdtempSync(join(tmpdir(), 'config-smoke-')))
const consumer = join(work, 'consumer')
const tsrsCalls = join(work, 'tsrs-calls')

function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, 'utf8'))
}

function writeFiles(dir: string, files: Record<string, string>) {
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true })
		writeFileSync(join(dir, path), content)
	}
}

function pack(dir: string): PackResult {
	return JSON.parse(
		execFileSync(
			'pnpm',
			['pack', '--json', '--pack-destination', join(work, 'tarballs')],
			{ cwd: dir, encoding: 'utf8' },
		),
	)
}

function devVersion(name: string) {
	return readJson<{ version: string }>(
		join(packageDir, 'node_modules', name, 'package.json'),
	).version
}

function tsrsBinary() {
	const tsrsDir = realpathSync(join(consumer, 'node_modules', 'tsrs'))
	const { optionalDependencies } = readJson<{
		optionalDependencies: Record<string, string>
	}>(join(tsrsDir, 'package.json'))
	const platforms = Object.keys(optionalDependencies)
		.map((name) => join(dirname(tsrsDir), name))
		.filter((dir) => existsSync(dir))
	assert.equal(platforms.length, 1)
	const [platform] = platforms
	assert.ok(platform)
	return join(platform, 'tsrs')
}

function extractPublished(tarball: string) {
	const extracted = join(work, 'extracted')
	mkdirSync(extracted)
	execFileSync('tar', ['-xzf', tarball, '-C', extracted])
	return join(extracted, 'package')
}

function packFixturePlugin() {
	writeFiles(join(work, 'fixture-plugin'), {
		'package.json': JSON.stringify({
			name: 'oxlint-plugin-fixture',
			version: '0.0.0',
			type: 'module',
			exports: './index.js',
		}),
		'index.js': `export default {
	meta: { name: 'fixture' },
	rules: {
		'no-marker': {
			create: (context) => ({
				Identifier(node) {
					if (node.name === 'FIXTURE_MARKER') {
						context.report({ node, message: 'fixture marker' })
					}
				},
			}),
		},
	},
}
`,
	})
	return pack(join(work, 'fixture-plugin')).filename
}

function packTestOnly(
	packageRoot: string,
	manifest: PublishedManifest,
	pluginTarball: string,
) {
	const testManifest: PublishedManifest = {
		...manifest,
		dependencies: {
			...manifest.dependencies,
			'oxlint-plugin-fixture': `file:${pluginTarball}`,
		},
		oxlintJsPlugins: { fixture: 'oxlint-plugin-fixture' },
	}
	writeFileSync(join(packageRoot, 'package.json'), JSON.stringify(testManifest))
	return pack(packageRoot).filename
}

const componentSource = `import * as stylex from '@stylexjs/stylex'

declare function useState(initial: number): number
declare function createElement(type: string, props: object): unknown

export const element = createElement('div', { children: 'x' })

export const styles = stylex.create({ root: { colr: 'red' } })

export function useMaybe(enabled: boolean) {
	if (enabled) {
		useState(0)
	}
	return enabled
}
`

function writeConsumer(configTarball: string) {
	writeFiles(consumer, {
		'package.json': JSON.stringify({
			name: 'consumer',
			private: true,
			type: 'module',
			devDependencies: {
				'@prncss-xyz/config': `file:${configTarball}`,
				jscpd: devVersion('jscpd'),
				oxfmt: devVersion('oxfmt'),
				oxlint: devVersion('oxlint'),
				tsrs: devVersion('tsrs'),
			},
		}),
		'pnpm-workspace.yaml': [
			'hoist: false',
			'publicHoistPattern: []',
			'autoInstallPeers: false',
			'strictPeerDependencies: true',
			'',
		].join('\n'),
		'oxlint.config.ts': `import core, { ignorePatterns } from '@prncss-xyz/config/oxlint/core'
import react from '@prncss-xyz/config/oxlint/react'
import stylex from '@prncss-xyz/config/oxlint/stylex'

export default {
	extends: [core, react, stylex],
	ignorePatterns,
	plugins: [],
	rules: { 'fixture/no-marker': 'error' },
	overrides: [
		{
			files: ['src/index.ts'],
			rules: { 'max-file-length/max-file-length': ['error', { utf16: 1 }] },
		},
	],
}
`,
		'oxfmt.config.ts': `import shared from '@prncss-xyz/config/oxfmt'

export default { ...shared }
`,
		'tsconfig.json': JSON.stringify({
			compilerOptions: {
				module: 'ESNext',
				moduleResolution: 'bundler',
				strict: true,
				target: 'ES2022',
			},
			include: ['src', 'scripts'],
		}),
		'src/index.ts': `export async function load(): Promise<number> {
	return 1
}

export function run() {
	debugger
	console.log('run')
	load()
	return FIXTURE_MARKER
}

declare const FIXTURE_MARKER: number
`,
		'src/hooks.ts': componentSource,
		'src/view.tsx': `${componentSource}
export function View() {
	return <img src="x" />
}
`,
		'src/ignored.gen.ts': 'debugger\n',
		'scripts/log.ts': 'debugger\nconsole.log(1)\nexport {}\n',
		'fmt/sample.ts': 'export function sample() {\n  return "x";\n}\n',
		'box/box.config.ts': `import { defineBoxConfig } from '@prncss-xyz/config/box'

export default defineBoxConfig({
	output: './Box.gen.tsx',
	props: {
		p: {
			type: 'token',
			file: './tokens.stylex.ts',
			export: 'space',
			properties: ['padding'],
		},
	},
})
`,
		'box/tokens.stylex.ts': `import { defineVars } from '@stylexjs/stylex'

export const space = defineVars({ none: '0px', 1: '4px' })
`,
	})
}

function installConsumer() {
	execFileSync('pnpm', ['install', '--no-frozen-lockfile'], {
		cwd: consumer,
		encoding: 'utf8',
	})
}

function lintConsumer(): Diagnostic[] {
	writeFileSync(
		join(work, 'tsrs-wrapper'),
		`#!/bin/sh\necho "$@" >> '${tsrsCalls}'\nexec '${tsrsBinary()}' "$@"\n`,
	)
	chmodSync(join(work, 'tsrs-wrapper'), 0o755)
	const lint = spawnSync(
		join(consumer, 'node_modules', '.bin', 'oxlint'),
		['--format', 'json', 'src', 'scripts'],
		{
			cwd: consumer,
			encoding: 'utf8',
			env: { ...process.env, TSRS_BINARY: join(work, 'tsrs-wrapper') },
		},
	)
	assert.equal(lint.stderr, '')
	assert.ok(lint.stdout.startsWith('{'), lint.stdout)
	return JSON.parse(lint.stdout).diagnostics
}

let published: PackResult
let publishedManifest: PublishedManifest
let lintDiagnostics: Diagnostic[]

before(() => {
	published = pack(packageDir)
	const packageRoot = extractPublished(published.filename)
	publishedManifest = readJson<PublishedManifest>(
		join(packageRoot, 'package.json'),
	)
	writeConsumer(
		packTestOnly(packageRoot, publishedManifest, packFixturePlugin()),
	)
	installConsumer()
	lintDiagnostics = lintConsumer()
})

after(() => {
	rmSync(work, { recursive: true, force: true })
})

function assertFired(expected: string) {
	const fired = lintDiagnostics.map(
		({ code, filename }) => `${filename} ${code}`,
	)
	assert.ok(fired.includes(expected), `${expected} not in: ${fired.join(', ')}`)
}

function assertNotInstalledForConsumer(name: string) {
	const require = createRequire(join(consumer, 'package.json'))
	assert.throws(() => require.resolve(name), { code: 'MODULE_NOT_FOUND' })
}

void test('the published tarball exposes only the entry points', () => {
	assert.deepEqual(Object.keys(publishedManifest.exports).sort(), [
		'./box',
		'./oxfmt',
		'./oxlint/core',
		'./oxlint/max-file-length',
		'./oxlint/react',
		'./oxlint/stylex',
		'./package.json',
		'./vite/invariant',
	])
	assert.deepEqual(
		published.files.filter(
			({ path }) =>
				!/^(package\.json|README(\..+)?|LICEN[CS]E(\..+)?)$/i.test(path) &&
				!path.startsWith('dist/'),
		),
		[],
	)
	assert.equal(publishedManifest.oxlintJsPlugins, undefined)
})

void test('the consumer loads the installed tarball, not the workspace', () => {
	const installed = realpathSync(
		join(consumer, 'node_modules', '@prncss-xyz', 'config'),
	)
	assert.ok(installed.startsWith(join(consumer, 'node_modules', '.pnpm')))
	const loaded = execFileSync(
		process.execPath,
		[
			'--input-type=module',
			'-e',
			`const [lint, react, stylex, fmt] = await Promise.all([import('@prncss-xyz/config/oxlint/core'), import('@prncss-xyz/config/oxlint/react'), import('@prncss-xyz/config/oxlint/stylex'), import('@prncss-xyz/config/oxfmt')])
process.stdout.write(JSON.stringify([lint.ignorePatterns, typeof lint.default.rules, react.default.overrides.length, stylex.default.overrides.length, fmt.default.useTabs]))`,
		],
		{ cwd: consumer, encoding: 'utf8' },
	)
	assert.equal(loaded, '[[".*","**/*.gen.*"],"object",2,1,true]')
})

void test('the invariant plugin guards messages from the installed tarball', () => {
	const guarded = execFileSync(
		process.execPath,
		[
			'--input-type=module',
			'-e',
			`const { guardInvariantMessages, invariantPlugin } = await import('@prncss-xyz/config/vite/invariant')
const result = await guardInvariantMessages("import { invariant } from 'lib'\\ninvariant(x, 'm')", 'input.ts', async () => true)
process.stdout.write(JSON.stringify([invariantPlugin({ packages: [] }).name, result.code]))`,
		],
		{ cwd: consumer, encoding: 'utf8' },
	)
	assert.equal(
		guarded,
		JSON.stringify([
			'prncss-xyz:invariant',
			"import { invariant } from 'lib'\ninvariant(x, import.meta.env.PROD ? undefined : ('m'))",
		]),
	)
})

void test('config dependencies resolve without hoisting', () => {
	assertNotInstalledForConsumer('oxlint-plugin-fixture')
	assertNotInstalledForConsumer('@stylexjs/eslint-plugin')
	assertNotInstalledForConsumer('oxc-parser')
	assert.equal(
		existsSync(join(consumer, 'node_modules', '.pnpm', 'node_modules')),
		false,
	)
})

void test('a shared rule fires and shared ignore patterns apply', () => {
	assertFired('src/index.ts eslint(no-debugger)')
	assert.equal(
		lintDiagnostics.some(({ filename }) => filename === 'src/ignored.gen.ts'),
		false,
	)
})

void test('the shared no-console override exempts scripts', () => {
	assertFired('src/index.ts eslint(no-console)')
	assertFired('scripts/log.ts eslint(no-debugger)')
	assert.equal(
		lintDiagnostics.some(
			({ code, filename }) =>
				`${filename} ${code}` === 'scripts/log.ts eslint(no-console)',
		),
		false,
	)
})

void test('the React hooks rules apply to TS files', () => {
	assertFired('src/hooks.ts react-hooks(rules-of-hooks)')
	assertFired('src/view.tsx react-hooks(rules-of-hooks)')
})

void test('the jsx-a11y, other React and StyleX rules apply only to JSX and TSX files', () => {
	assertFired('src/view.tsx jsx-a11y(alt-text)')
	assertFired('src/view.tsx react(no-children-prop)')
	assertFired('src/view.tsx stylex(valid-styles)')
	assert.deepEqual(
		lintDiagnostics
			.filter(({ filename }) => filename === 'src/hooks.ts')
			.map(({ code }) => code),
		['react-hooks(rules-of-hooks)'],
	)
})

void test('a rule from a plugin that only the config depends on fires', () => {
	assertFired('src/index.ts fixture(no-marker)')
})

void test('the core max-file-length rule fires', () => {
	assertFired('src/index.ts max-file-length(max-file-length)')
})

void test('type-aware linting runs on tsrs', () => {
	assertNotInstalledForConsumer('oxlint-tsgolint')
	assertFired('src/index.ts typescript(no-floating-promises)')
	assert.equal(readFileSync(tsrsCalls, 'utf8'), '--lint headless\n')
})

void test('the shared format applies', () => {
	execFileSync(
		join(consumer, 'node_modules', '.bin', 'oxfmt'),
		['fmt/sample.ts'],
		{ cwd: consumer },
	)
	assert.equal(
		readFileSync(join(consumer, 'fmt', 'sample.ts'), 'utf8'),
		"export function sample() {\n\treturn 'x'\n}\n",
	)
})

void test('gen-box generates a Box from a config typed by ./box', () => {
	const genBox = join(consumer, 'node_modules', '.bin', 'gen-box')
	execFileSync(genBox, ['box/box.config.ts'], { cwd: consumer })
	const source = readFileSync(join(consumer, 'box', 'Box.gen.tsx'), 'utf8')
	assert.ok(source.includes("import { space } from './tokens.stylex'"), source)
	assert.ok(source.includes("p?: 'none' | '1'"), source)
	assert.equal(
		execFileSync(genBox, ['box/box.config.ts', '--check'], {
			cwd: consumer,
			encoding: 'utf8',
		}),
		'box/Box.gen.tsx is up to date\n',
	)
})

function fakeVp(lintReport: object) {
	const bin = join(work, 'fake-vp')
	writeFiles(bin, {
		vp: `#!/bin/sh\n[ "$1" = fmt ] && exit 0\nprintf '%s' '${JSON.stringify(lintReport)}'\n`,
	})
	chmodSync(join(bin, 'vp'), 0o755)
	return bin
}

function coach(project: string, bin: string, ...paths: readonly string[]) {
	const run = spawnSync(
		join(consumer, 'node_modules', '.bin', 'coach'),
		paths,
		{
			cwd: project,
			encoding: 'utf8',
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
		},
	)
	assert.equal(run.stderr, '')
	return { status: run.status, stdout: run.stdout }
}

function sourceGuide(name: string) {
	return readFileSync(
		join(packageDir, 'src', 'coach', 'coaching', `${name}.md`),
		'utf8',
	)
}

void test('coach prints the guide shipped in the tarball, running only the tools its project declares', () => {
	const bin = fakeVp({
		diagnostics: [
			{
				code: 'typescript(no-explicit-any)',
				filename: 'src/index.ts',
				labels: [{ span: { column: 1, line: 2 } }],
				message: 'Unexpected any.',
				severity: 'error',
			},
		],
	})
	const project = join(work, 'coach-project')
	writeFiles(project, {
		'package.json': JSON.stringify({ devDependencies: { 'vite-plus': '^1' } }),
	})
	assert.deepEqual(coach(project, bin, 'src/index.ts'), {
		status: 1,
		stdout: `── no-explicit-any (1) ──\n${sourceGuide('no-explicit-any')}\nsrc/index.ts:2:1: error typescript(no-explicit-any): Unexpected any.\n`,
	})
})

void test('coach finds duplicated code in a project that declares only jscpd', () => {
	const project = join(work, 'duplicated-project')
	writeFiles(project, {
		'package.json': JSON.stringify({ devDependencies: { jscpd: '^5' } }),
		'src/first.ts': componentSource,
		'src/second.ts': componentSource,
	})
	const { status, stdout } = coach(
		project,
		join(consumer, 'node_modules', '.bin'),
	)
	assert.equal(status, 1)
	assert.ok(
		stdout.startsWith(
			`── duplicated-code (1) ──\n${sourceGuide('duplicated-code')}\nsrc/first.ts:1:1: error duplicated-code: `,
		),
		stdout,
	)
	assert.ok(stdout.includes(' is duplicated at src/second.ts:1:1-'), stdout)
})
