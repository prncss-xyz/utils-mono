import { describe, expect, it, vi } from 'vitest'

import {
	atomFamily,
	derivedAtom,
	primitiveAtom,
	TRANSIENT,
	type AtomSymbol,
	type Read,
} from '.'
import {
	countOperations,
	countsByName,
	createStore,
	flushMicrotask,
} from './utils.testing'

/**
 * A diamond over `source` whose shared `base` is read by every other node,
 * twice by `right`. Its value is `40 * source + 1`.
 */
function diamond(
	source: AtomSymbol<number, any>,
	evaluated: (name: string) => void = () => {},
) {
	function node(name: string, getter: (read: Read) => number) {
		return derivedAtom(
			(read) => {
				evaluated(name)
				return getter(read)
			},
			null,
			{ name },
		)
	}
	const base = node('base', (read) => read(source) * 10)
	const left = node('left', (read) => read(base) + 1)
	const right = node('right', (read) => read(base) + read(base))
	return node('top', (read) => read(left) + read(right) + read(base))
}

function eachDiamondNode(evaluations: number) {
	return {
		base: evaluations,
		left: evaluations,
		right: evaluations,
		top: evaluations,
	}
}

describe('immediate reads', () => {
	it.each([
		{ title: 'unread', subscribed: false, notifications: 0 },
		{ title: 'subscribed', subscribed: true, notifications: 1 },
	])(
		'shows a write at once to peek, resolved handles, families and $title derived atoms',
		async ({ subscribed, notifications }) => {
			const count = primitiveAtom(0)
			const members = atomFamily((_key: string) => primitiveAtom(0))
			const doubled = derivedAtom((read) => read(count) * 2)
			const store = createStore()
			const notify = vi.fn()
			if (subscribed) store.subscribe(doubled, notify)
			await flushMicrotask()
			const handle = store.resolve(count)
			const member = store.resolve(members, 'key')
			store.send(count, 1)
			expect([store.peek(count), handle.peek(), store.peek(doubled)]).toEqual([
				1, 1, 2,
			])
			handle.send((value) => value + 1)
			member.send(5)
			expect([
				store.peek(count),
				store.peek(doubled),
				store.peek(members, 'key'),
				member.peek(),
			]).toEqual([2, 4, 5, 5])
			expect(notify).not.toHaveBeenCalled()
			await flushMicrotask()
			expect(notify).toHaveBeenCalledTimes(notifications)
		},
	)

	it.each([
		['transient', TRANSIENT, 3],
		['retained', Infinity, 1],
	])(
		'evaluates %s family members once per resolved instance across reads',
		(_retention, TTL, memberEvaluations) => {
			const source = primitiveAtom(0)
			const members = atomFamily(
				(key: number) =>
					derivedAtom((read) => read(source) + key, null, { name: 'member' }),
				{ TTL },
			)
			const pair = derivedAtom(
				(read) => read(members, 1) + read(members, 1),
				null,
				{ name: 'pair' },
			)
			const store = createStore()
			const instrumentation = countOperations(store)
			const reads: number[] = []
			const setter = derivedAtom(null, (read, write) => {
				write(source, 1)
				reads.push(read(pair), read(pair), read(members, 1))
			})
			store.send(setter)
			expect(reads).toEqual([4, 4, 2])
			expect(countsByName(instrumentation, 'getters')).toEqual({
				member: memberEvaluations,
				pair: 1,
			})
		},
	)

	it('recomputes after a write made by a nested setter', async () => {
		const source = primitiveAtom(0)
		const top = diamond(source)
		const bump = derivedAtom(null, (read, write) =>
			write(source, read(source) + 1),
		)
		const reads: number[] = []
		const setter = derivedAtom(null, (read, write) => {
			write(source, 1)
			reads.push(read(top))
			write(bump)
			reads.push(read(top), read(top))
		})
		const store = createStore()
		const instrumentation = countOperations(store)
		store.send(setter)
		expect(reads).toEqual([41, 81, 81])
		expect(countsByName(instrumentation, 'getters')).toEqual(eachDiamondNode(2))
		expect(store.peek(top)).toBe(81)
	})

	it('runs each getter once for repeated reads made by a setter during hydration', () => {
		const source = primitiveAtom(0)
		const evaluations: Record<string, number> = {}
		const top = diamond(source, (name) => {
			evaluations[name] = (evaluations[name] ?? 0) + 1
		})
		const recorded = primitiveAtom(0)
		const record = derivedAtom(null, (read, write) =>
			write(recorded, read(top) + read(top)),
		)
		const store = createStore([[source, 1], [record]])
		expect(evaluations).toEqual(eachDiamondNode(1))
		expect(store.peek(recorded)).toBe(82)
	})

	it('runs each getter once for repeated reads made by onMount and a setter it calls', async () => {
		const source = primitiveAtom(0)
		const top = diamond(source)
		const recorded = primitiveAtom(0)
		const record = derivedAtom(null, (read, write) =>
			write(recorded, read(top) + read(top)),
		)
		const seen: number[] = []
		const mounted = primitiveAtom(0, {
			onMount: (read, write) => {
				write(source, 1)
				write(record)
				seen.push(read(top))
			},
		})
		const store = createStore()
		const instrumentation = countOperations(store)
		store.subscribe(mounted, () => {})
		await flushMicrotask()
		expect(seen).toEqual([41])
		expect(countsByName(instrumentation, 'getters')).toEqual(eachDiamondNode(1))
		expect(store.peek(recorded)).toBe(82)
	})

	it('recomputes a value that read a family member evicted since', async () => {
		let firstInstance = true
		const members = atomFamily(
			() => {
				const initial = firstInstance ? 5 : 0
				firstInstance = false
				return primitiveAtom(initial)
			},
			{
				TTL: 0,
			},
		)
		const other = primitiveAtom(0)
		const trigger = primitiveAtom(0)
		const total = derivedAtom((read) => read(members, 1) + read(other))
		const reads: number[] = []
		const readTotal = derivedAtom(null, (read) => reads.push(read(total)))
		const writeAndRead = derivedAtom(null, (read, write) => {
			write(other, 1)
			reads.push(read(total))
		})
		const store = createStore()
		const unsubscribeMember = store.subscribe(members, 1, () => {})
		store.subscribe(trigger, () => {
			void Promise.resolve().then(() => store.send(readTotal))
			store.send(writeAndRead)
		})
		await flushMicrotask()
		unsubscribeMember()
		store.send(trigger, 1)
		await flushMicrotask()
		await flushMicrotask()
		expect(reads).toEqual([6, 1])
	})

	it('links a dependency a read adds to a subscribed atom at once and defers mounting it and releasing the dropped one to the flush', async () => {
		const events: string[] = []
		function resource(name: string, initial: number) {
			return primitiveAtom(initial, {
				onMount: () => {
					events.push(`${name} mount`)
					return () => events.push(`${name} unmount`)
				},
			})
		}
		const selectSecond = primitiveAtom(false)
		const first = resource('first', 1)
		const second = resource('second', 10)
		const picked = derivedAtom((read) =>
			read(selectSecond) ? read(second) : read(first),
		)
		const store = createStore()
		store.subscribe(picked, () => {})
		await flushMicrotask()
		store.send(selectSecond, true)
		expect(store.peek(picked)).toBe(10)
		store.send(second, 20)
		expect(store.peek(picked)).toBe(20)
		expect(events).toEqual(['first mount'])
		await flushMicrotask()
		expect(events).toEqual(['first mount', 'second mount', 'first unmount'])
	})
})
