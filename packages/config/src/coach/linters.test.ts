import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, test } from 'vite-plus/test'

import { linters } from './linters.ts'

const files = readdirSync(join(import.meta.dirname, 'coaching'))
	.filter((file) => file !== 'LICENSE.md')
	.map((file) => file.replace(/\.md$/, ''))
const named = new Set(linters.flatMap(({ guides }) => [...guides.values()]))

test('every guide a mapper names exists', () => {
	expect([...named].filter((guide) => !files.includes(guide))).toEqual([])
})

test('every guide is named by a mapper', () => {
	expect(files.filter((guide) => !named.has(guide))).toEqual([])
})
