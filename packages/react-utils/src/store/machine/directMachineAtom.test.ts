import { describe, expect, it } from 'vitest'

import { RESET } from '../../functions'
import { flushMicrotask } from '../../utils.testing'
import { createStore, primitiveAtom } from '../store'
import { directMachineAtom } from './directMachineAtom'

describe('directMachineAtom', () => {
	it('supports handlers returning RESET', async () => {
		const [machine, events] = directMachineAtom(
			{ count: 0 },
			{ set: (count: number) => ({ count }), reset: (_payload: void) => RESET },
		)
		const store = createStore()
		store.send(events.set, 5)
		await flushMicrotask()
		expect(store.peek(events.reset.can)).toBe(true)
		expect(store.peek(events.reset.next)).toEqual({ count: 0 })
		store.send(events.reset)
		await flushMicrotask()
		expect(store.peek(machine)).toEqual({ count: 0 })
	})

	it('infers event, payload, and state types', async () => {
		const [machine, events] = directMachineAtom(
			{ count: 0, status: 'idle' },
			{
				inc: (payload: number, state) => ({
					count: state.count + payload,
				}),
			},
		)
		const store = createStore()

		expect(store.peek(machine)).toEqual({ count: 0, status: 'idle' })
		store.send(events.inc, 5)
		await flushMicrotask()
		expect(store.peek(machine)).toEqual({ count: 5, status: 'idle' })
		store.send(machine, RESET)
		await flushMicrotask()
		expect(store.peek(machine)).toEqual({ count: 0, status: 'idle' })
	})

	it('supports custom result and factory options', async () => {
		function factory<T>(value: T) {
			return primitiveAtom(value)
		}
		const [machine, events] = directMachineAtom(
			{ count: 0 },
			{
				inc: (payload: number, state) => ({
					count: state.count + payload,
				}),
			},
			{
				factory,
				result: (state) => `Count: ${state.count}`,
			},
		)
		const store = createStore()

		expect(store.peek(machine)).toBe('Count: 0')
		store.send(events.inc, 5)
		await flushMicrotask()
		expect(store.peek(machine)).toBe('Count: 5')
	})
})
