import { describe, expect, it, vi } from 'vitest'

import {
	atomFamily,
	derivedAtom,
	effectAtom,
	primitiveAtom,
	type EffectAtom,
} from '..'
import { createStore, flushMicrotask } from '../utils.testing'

describe('effect atoms', () => {
	it('tracks direct atoms and families and batches changes into one rerun', async () => {
		const source = primitiveAtom(1)
		const untouched = primitiveAtom(0)
		const values = atomFamily((key: string) => primitiveAtom(key.length))
		const observed = derivedAtom((read) => read(source) * 2)
		const runs = vi.fn()
		const effect = effectAtom((read) => {
			runs(read(source), read(observed), read(values, 'key'))
		})
		const store = createStore()
		const unmount = store.mountEffect(effect)
		expect(runs).not.toHaveBeenCalled()
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[1, 2, 3]])
		store.send(untouched, 9)
		await flushMicrotask()
		expect(runs).toHaveBeenCalledOnce()
		store.send(source, 2)
		store.send(source, 3)
		store.send(values, 'key', 4)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([
			[1, 2, 3],
			[3, 6, 4],
		])
		unmount()
	})

	it('keeps the dependencies a running effect read when its body retains it again', async () => {
		const source = primitiveAtom(0)
		const runs = vi.fn()
		const store = createStore()
		const disposers: (() => void)[] = []
		let retainedAgain = false
		const effect: EffectAtom = effectAtom((read) => {
			runs(read(source))
			if (retainedAgain) return
			retainedAgain = true
			disposers.push(store.mountEffect(effect))
		})
		disposers.push(store.mountEffect(effect))
		await flushMicrotask()
		store.send(source, 1)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[0], [1]])
		for (const dispose of disposers) dispose()
	})

	it('writes atoms, derived atoms and families at once and notifies in the following flush', async () => {
		const target = primitiveAtom(0)
		const doubled = derivedAtom(
			(read) => read(target) * 2,
			(_read, write, value: number) => write(target, value / 2),
		)
		const values = atomFamily((_key: string) => primitiveAtom(0))
		const store = createStore()
		const notify = vi.fn()
		store.subscribe(doubled, notify)
		const unmount = store.mountEffect(
			effectAtom(
				() => undefined,
				(_next, _last, _read, write) => {
					write(target, 1)
					write(doubled, 6)
					write(values, 'key', (value) => value + 1)
				},
			),
		)
		await flushMicrotask()
		expect(store.peek(target)).toBe(3)
		expect(store.peek(doubled)).toBe(6)
		expect(store.peek(values, 'key')).toBe(1)
		expect(notify).not.toHaveBeenCalled()
		await flushMicrotask()
		expect(notify).toHaveBeenCalledOnce()
		unmount()
	})

	it('keeps undefined reads real and resets dependency tracking after remount', async () => {
		const count = primitiveAtom<number | undefined>(undefined)
		const runs = vi.fn()
		const cleanup = vi.fn()
		const effect = effectAtom((read) => {
			runs(read(count))
			return cleanup
		})
		const store = createStore()
		const unmount = store.mountEffect(effect)
		await flushMicrotask()
		store.send(count, 1)
		await flushMicrotask()
		store.send(count, undefined)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[undefined], [1], [undefined]])
		unmount()
		unmount()
		expect(cleanup).toHaveBeenCalledTimes(3)
		const unmountAgain = store.mountEffect(effect)
		await flushMicrotask()
		expect(runs).toHaveBeenCalledTimes(4)
		unmountAgain()
		expect(cleanup).toHaveBeenCalledTimes(4)
	})

	it('settles mount writes before the first tracked read returns', async () => {
		const events: string[] = []
		const source = primitiveAtom(0, {
			onMount: (_read, write) => {
				events.push('source mount')
				write(source, 2)
				return () => events.push('source unmount')
			},
		})
		const consumer = derivedAtom((read) => read(source) * 2, undefined, {
			onMount: (read) => {
				events.push(`consumer mount:${read(source)}`)
				return () => events.push('consumer unmount')
			},
		})
		const store = createStore()
		const unmount = store.mountEffect(
			effectAtom((read) => {
				events.push(`effect:${read(consumer)}`)
				return () => events.push('effect cleanup')
			}),
		)
		await flushMicrotask()
		expect(events).toEqual(['source mount', 'consumer mount:2', 'effect:4'])
		unmount()
		expect(events).toEqual([
			'source mount',
			'consumer mount:2',
			'effect:4',
			'effect cleanup',
			'consumer unmount',
			'source unmount',
		])
	})

	it('does not rerun when its dependencies return to the values of its previous run', async () => {
		const source = primitiveAtom(0)
		const parity = derivedAtom((read) => read(source) % 2)
		const runs = vi.fn()
		const store = createStore()
		store.mountEffect(
			effectAtom((read) => {
				runs(read(source), read(parity))
			}),
		)
		await flushMicrotask()
		store.send(source, 1)
		expect(store.peek(parity)).toBe(1)
		store.send(source, 0)
		expect(store.peek(parity)).toBe(0)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[0, 0]])
		store.send(source, 1)
		expect(store.peek(parity)).toBe(1)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([
			[0, 0],
			[1, 1],
		])
	})

	it('runs once with a value a subscriber wrote earlier in its flush', async () => {
		const trigger = primitiveAtom(0)
		const target = primitiveAtom(0)
		const runs = vi.fn()
		const store = createStore()
		store.subscribe(trigger, () => store.send(target, (value) => value + 10))
		store.mountEffect(
			effectAtom((read) => {
				runs(read(target))
			}),
		)
		await flushMicrotask()
		store.send(trigger, 1)
		store.send(target, 1)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[0], [11]])
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[0], [11]])
	})

	it('settles a diamond once per batch before its observing effect', async () => {
		const source = primitiveAtom(0)
		const left = derivedAtom((read) => read(source) + 1)
		const right = derivedAtom((read) => read(source) + 2)
		const leaf = derivedAtom((read) => read(left) + read(right))
		const runs = vi.fn()
		const store = createStore()
		const unmount = store.mountEffect(
			effectAtom((read) => {
				runs(read(leaf), read(source))
			}),
		)
		await flushMicrotask()
		store.send(source, 1)
		store.send(source, 2)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([
			[3, 0],
			[7, 2],
		])
		unmount()
	})
})
