import { describe, expect, it, vi } from 'vitest'

import {
	derivedAtom,
	effectAtom,
	primitiveAtom,
	type AtomSymbol,
	type Read,
} from '..'
import { createStore, flushMicrotask, mountCount } from '../utils.testing'

describe('mount order within a flush', () => {
	it('counts a nested subscribe made while an unmounted instance is being retained', async () => {
		const flag = primitiveAtom(true)
		const nestedSubscribe = vi.fn()
		const evaluate = vi.fn()
		const inner = primitiveAtom(5, {
			onMount: () => () => {
				store.subscribe(derived, () => {})
				nestedSubscribe()
			},
		})
		const middle = derivedAtom((read) => {
			evaluate()
			return read(flag) ? read(inner) : 0
		})
		const derived = derivedAtom((read) => {
			evaluate()
			return read(middle) + 1
		})
		const cleanupSubscriber = primitiveAtom(0, {
			onMount: () => () => {
				store.subscribe(derived, () => {})
			},
		})
		const gate = derivedAtom((read) =>
			read(flag) ? read(cleanupSubscriber) : 0,
		)
		const store = createStore()
		store.peek(derived)
		store.subscribe(gate, () => {})
		store.subscribe(middle, () => {})
		await flushMicrotask()
		store.send(flag, false)
		await flushMicrotask()
		expect(nestedSubscribe).toHaveBeenCalledOnce()
		expect(mountCount(store, derived)).toBe(2)
		expect(evaluate).toHaveBeenCalledTimes(4)
	})

	function swappable() {
		const events: string[] = []
		function resource(name: string, value: number) {
			return primitiveAtom(value, {
				onMount: (_read, _write, mountEffect) => {
					events.push(`${name} mount`)
					mountEffect(
						effectAtom(() => {
							events.push(`${name} setup`)
							return () => events.push(`${name} cleanup`)
						}),
					)
					return () => events.push(`${name} unmount`)
				},
			})
		}
		const first = resource('first', 1)
		const second = resource('second', 2)
		const selectFirst = primitiveAtom(true)
		function select(read: Read) {
			return read(selectFirst) ? read(first) : read(second)
		}
		return { events, selectFirst, select }
	}

	it('keeps reconciling when a later mount write switches a mounted consumer', async () => {
		const { events, selectFirst, select } = swappable()
		const consumer = derivedAtom(select)
		const trigger = primitiveAtom(0, {
			onMount: (_read, write) => {
				write(selectFirst, false)
			},
		})
		const store = createStore()
		const unsubscribe = store.subscribe(consumer, () => {})
		await flushMicrotask()
		expect(events).toEqual(['first mount', 'first setup'])

		const unsubscribeTrigger = store.subscribe(trigger, () => {})
		await flushMicrotask()
		expect(events).toEqual([
			'first mount',
			'first setup',
			'second mount',
			'second setup',
			'first cleanup',
			'first unmount',
		])

		unsubscribeTrigger()
		unsubscribe()
		expect(events.slice(6)).toEqual(['second cleanup', 'second unmount'])
	})

	it.each<{
		name: string
		root: (
			outer: AtomSymbol<string | null | undefined, never>,
		) => AtomSymbol<string | null | undefined, never>
	}>([
		{ name: 'subscribed', root: (outer) => outer },
		{
			name: 'read by a subscribed instance',
			root: (outer) => derivedAtom((read) => read(outer)),
		},
	])(
		're-runs consumers before guarded dependencies when the consumer is $name',
		async ({ root }) => {
			const items = primitiveAtom([{ name: 'a' }])
			const index = primitiveAtom(0)
			const valid = primitiveAtom(true)
			const cleanupDetail = vi.fn()
			const detailGetter = vi.fn((read: Read) => read(items)[read(index)]?.name)
			const detail = derivedAtom(detailGetter, () => {}, {
				onMount: () => cleanupDetail,
			})
			const outer = derivedAtom((read) => (read(valid) ? read(detail) : null))
			const store = createStore()
			const unsubscribe = store.subscribe(root(outer), () => {})
			await flushMicrotask()
			expect(detailGetter).toHaveBeenCalledOnce()
			store.send(index, 3)
			store.send(valid, false)
			await flushMicrotask()
			expect(detailGetter).toHaveBeenCalledOnce()
			expect(cleanupDetail).toHaveBeenCalledOnce()
			expect(store.peek(outer)).toBeNull()
			unsubscribe()
		},
	)

	it('stops walking a node released by a mount write below it', async () => {
		const flag = primitiveAtom(false)
		const source = primitiveAtom(0)
		const writer = primitiveAtom(0, {
			onMount: (_read, write) => {
				write(source, 1)
			},
		})
		const releasedGetter = vi.fn((read: Read) =>
			read(flag) ? read(writer) + read(source) : read(source),
		)
		const released = derivedAtom(releasedGetter)
		const consumer = derivedAtom((read) =>
			read(source) === 0 ? read(released) : -1,
		)
		const seen: number[] = []
		const store = createStore()
		store.subscribe(consumer, () => {})
		store.mountEffect(
			effectAtom((read) => {
				seen.push(read(consumer))
			}),
		)
		store.send(flag, true)
		await flushMicrotask()
		expect(seen).toEqual([-1])
		expect(mountCount(store, released)).toBe(0)
		expect(mountCount(store, writer)).toBe(0)
		expect(releasedGetter).toHaveBeenCalledTimes(2)
	})
})
