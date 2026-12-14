import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'vite-plus/test'

import { createPackageMatcher, guardInvariantMessages } from './invariant.ts'

const source = 'lib'

async function guard(code: string, filename = 'input.ts') {
	const result = await guardInvariantMessages(
		code,
		filename,
		async (s) => s === source,
	)
	return result?.code ?? null
}

describe('guardInvariantMessages', () => {
	test('guards the message of an imported invariant call', async () => {
		expect(
			await guard(`import { invariant } from 'lib'
invariant(x, 'message')`),
		).toBe(`import { invariant } from 'lib'
invariant(x, import.meta.env.PROD ? undefined : ('message'))`)
	})

	test('guards lazy messages without evaluating them', async () => {
		expect(
			await guard(`import { invariant } from 'lib'
invariant(x, () => 'message')`),
		).toBe(`import { invariant } from 'lib'
invariant(x, import.meta.env.PROD ? undefined : (() => 'message'))`)
	})

	test('follows aliased imports', async () => {
		expect(
			await guard(`import { invariant as check } from 'lib'
check(x, 'message')`),
		).toBe(`import { invariant as check } from 'lib'
check(x, import.meta.env.PROD ? undefined : ('message'))`)
	})

	test('guards calls nested in the message', async () => {
		expect(
			await guard(`import { invariant } from 'lib'
invariant(x, () => (invariant(y, 'inner'), 'outer'))`),
		).toBe(`import { invariant } from 'lib'
invariant(x, import.meta.env.PROD ? undefined : (() => (invariant(y, import.meta.env.PROD ? undefined : ('inner')), 'outer')))`)
	})

	test('handles TypeScript and JSX', async () => {
		expect(
			await guard(
				`import { invariant } from 'lib'
const f = (x: unknown) => { invariant(x, 'message'); return <div /> }`,
				'input.tsx',
			),
		).toBe(`import { invariant } from 'lib'
const f = (x: unknown) => { invariant(x, import.meta.env.PROD ? undefined : ('message')); return <div /> }`)
	})

	test.each([
		['a call without message', `import { invariant } from 'lib'\ninvariant(x)`],
		[
			'an import from another source',
			`import { invariant } from 'other'\ninvariant(x, 'message')`,
		],
		[
			'another export of the source',
			`import { assert as invariant } from 'lib'\ninvariant(x, 'message')`,
		],
		[
			'a shadowing parameter',
			`import { invariant } from 'lib'\nfunction f(invariant) { invariant(x, 'message') }`,
		],
		[
			'a shadowing hoisted declaration',
			`import { invariant } from 'lib'\n{ invariant(x, 'message'); function invariant() {} }`,
		],
		[
			'a type-only import',
			`import type { invariant } from 'lib'\ninvariant(x, 'message')`,
		],
		['a spread message', `import { invariant } from 'lib'\ninvariant(x, ...m)`],
		['a member call', `import { invariant } from 'lib'\no.invariant(x, 'm')`],
	])('leaves %s alone', async (_, code) => {
		expect(await guard(code)).toBeNull()
	})

	test('maps guarded code back to the source', async () => {
		const code = `import { invariant } from 'lib'\ninvariant(x, 'message')`
		const result = await guardInvariantMessages(
			code,
			'input.ts',
			async (s) => s === source,
		)
		expect(result?.map.sources).toEqual(['input.ts'])
		expect(result?.map.sourcesContent).toEqual([code])
		expect(result?.map.mappings).not.toBe('')
	})

	test('rejects code that does not parse', async () => {
		await expect(guard('invariant(')).rejects.toThrow('input.ts')
	})
})

describe('createPackageMatcher', () => {
	const root = mkdtempSync(join(tmpdir(), 'invariant-'))
	afterAll(() => rmSync(root, { recursive: true, force: true }))

	function manifest(directory: string, content: object) {
		mkdirSync(directory, { recursive: true })
		writeFileSync(join(directory, 'package.json'), JSON.stringify(content))
	}

	const library = join(root, 'library')
	manifest(library, { name: '@scope/lib' })
	manifest(join(library, 'dist'), { type: 'module' })
	manifest(join(root, 'other'), { name: 'other' })
	const belongs = createPackageMatcher(['@scope/lib'])

	test.each([
		['a source file', join(library, 'src/functions.ts'), true],
		['a file under a nameless manifest', join(library, 'dist/index.mjs'), true],
		['a file with a query', join(library, 'src/a.ts') + '?raw', true],
		['a file of another package', join(root, 'other/index.js'), false],
		['a file outside any package', join(root, 'loose.js'), false],
		['a scoped bare specifier', '@scope/lib/sub', true],
		['another bare specifier', 'lib', false],
		['a virtual module', '\0virtual', false],
	])('matches %s: %s', (_, id, expected) => {
		expect(belongs(id)).toBe(expected)
	})
})
