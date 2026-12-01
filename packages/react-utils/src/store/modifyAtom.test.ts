import { describe, expect, expectTypeOf, it } from 'vitest'

import { modifyAtom } from './modifyAtom'
import { createStore, primitiveAtom } from './store'
import { flushMicrotask } from './store/utils.testing'

function setup() {
	const source = primitiveAtom(1)
	const doubled = modifyAtom(
		(read) => read(source) * 2,
		(_read, write, value) => write(source, value / 2),
	)
	return { store: createStore(), source, doubled }
}

describe('modifyAtom', () => {
	it('reads through the getter and writes values through the setter', async () => {
		const { store, source, doubled } = setup()
		expectTypeOf(store.peek(doubled)).toEqualTypeOf<number>()
		expect(store.peek(doubled)).toBe(2)
		store.send(doubled, 8)
		await flushMicrotask()
		expect(store.peek(source)).toBe(4)
		expect(store.peek(doubled)).toBe(8)
	})

	it('applies modify functions to the current value', async () => {
		const { store, source, doubled } = setup()
		store.send(doubled, (value) => value + 4)
		await flushMicrotask()
		expect(store.peek(source)).toBe(3)
	})
})
