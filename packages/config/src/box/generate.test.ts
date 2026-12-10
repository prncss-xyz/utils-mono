import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, test } from 'vite-plus/test'

import type { BoxConfig } from './config.ts'
import {
	isBoxUpToDate,
	loadBoxConfig,
	renderBox,
	writeBox,
} from './generate.ts'

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url))
const configPath = join(fixtures, 'inline.config.ts')
const displayedFixtures = relative(process.cwd(), fixtures)

const space = { file: './tokens.stylex.ts', export: 'space' } as const

function render(props: BoxConfig['props'], output = './Inline.gen.tsx') {
	return renderBox({ output, props }, configPath).source
}

function appliedProps(source: string) {
	return [...source.matchAll(/^\t\t(\w+)(?: !== undefined &&| &&|,$)/gm)].map(
		([, name]) => name,
	)
}

describe('loadBoxConfig', () => {
	test('renders the fixture config', async () => {
		const fixtureConfig = join(fixtures, 'box.config.ts')
		const generated = renderBox(
			await loadBoxConfig(fixtureConfig),
			fixtureConfig,
		)
		expect(generated.outputPath).toBe(join(fixtures, 'Box.gen.tsx'))
		await expect(generated.source).toMatchFileSnapshot('./fixtures/Box.gen.tsx')
	})

	test('fails on a config module without default export', async () => {
		await expect(
			loadBoxConfig(join(fixtures, 'no-default.config.ts')),
		).rejects.toThrow(
			'no-default.config.ts: default export must be a Box config',
		)
	})
})

describe('renderBox', () => {
	test('applies props in config order, then style', () => {
		const pl = { type: 'token', ...space, properties: ['paddingLeft'] } as const
		const px = {
			type: 'token',
			...space,
			properties: ['paddingLeft', 'paddingRight'],
		} as const
		expect(appliedProps(render({ pl, px }))).toEqual(['pl', 'px', 'style'])
		expect(appliedProps(render({ px, pl }))).toEqual(['px', 'pl', 'style'])
	})

	test('imports each token export once, relative to the output', () => {
		const source = render(
			{
				p: { type: 'token', ...space, properties: ['padding'] },
				gap: { type: 'token', ...space, properties: ['gap'] },
				tone: {
					type: 'token',
					file: './tokens.stylex.ts',
					export: 'tone',
					properties: ['color'],
				},
			},
			'./out/Inline.gen.tsx',
		)
		expect(source).toContain(
			"\nimport { space, tone } from '../tokens.stylex'\n\n",
		)
	})

	test('fails on a malformed token file', () => {
		expect(() =>
			render({
				p: {
					type: 'token',
					file: './malformed.stylex.ts',
					export: 'plain',
					properties: ['padding'],
				},
			}),
		).toThrow(
			`props.p: \`plain\` in ${displayedFixtures}/malformed.stylex.ts must be \`export const plain = defineVars({ <literal keys> })\``,
		)
	})

	test('fails on a missing token export', () => {
		expect(() =>
			render({
				p: {
					type: 'token',
					...space,
					export: 'absent',
					properties: ['padding'],
				},
			}),
		).toThrow(
			`props.p: ${displayedFixtures}/tokens.stylex.ts has no \`export const absent\``,
		)
	})
})

describe('isBoxUpToDate', () => {
	test('tells whether the output matches the config', () => {
		const dir = mkdtempSync(join(tmpdir(), 'box-'))
		try {
			const output = join(dir, 'Box.gen.tsx')
			const pl = {
				type: 'token',
				...space,
				properties: ['paddingLeft'],
			} as const
			const before = renderBox({ output, props: { pl } }, configPath)
			expect(isBoxUpToDate(before)).toBe(false)
			writeBox(before)
			expect(isBoxUpToDate(before)).toBe(true)
			const after = renderBox(
				{
					output,
					props: { pl, pr: { ...pl, properties: ['paddingRight'] } },
				},
				configPath,
			)
			expect(isBoxUpToDate(after)).toBe(false)
		} finally {
			rmSync(dir, { recursive: true })
		}
	})
})
