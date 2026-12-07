import { describe, expect, it, vi } from 'vitest'

import { effectAtom, primitiveAtom, type EffectAtom } from '..'
import { noop } from '../../../functions'
import { createStore, flushMicrotask } from '../utils.testing'

describe('effect atoms', () => {
	it('provides previous selected values and shares batched runs across references', async () => {
		const source = primitiveAtom(0)
		const runs = vi.fn()
		const cleanup = vi.fn()
		const effect = effectAtom(
			(read) => read(source),
			(next, last) => {
				runs(next, last)
				return cleanup
			},
		)
		const store = createStore()
		const unmountFirst = store.mountEffect(effect)
		const unmountSecond = store.mountEffect(effect)
		expect(runs).not.toHaveBeenCalled()
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[0, undefined]])
		store.send(source, 1)
		store.send(source, 2)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([
			[0, undefined],
			[2, 0],
		])
		expect(cleanup).toHaveBeenCalledOnce()
		unmountFirst()
		expect(cleanup).toHaveBeenCalledOnce()
		unmountSecond()
		expect(cleanup).toHaveBeenCalledTimes(2)
	})

	it('isolates previous selected values per store and resets them on remount', async () => {
		const source = primitiveAtom(0)
		const runs = vi.fn()
		const effect = effectAtom(
			(read) => read(source),
			(next, last) => runs(next, last),
		)
		const first = createStore()
		const second = createStore([[source, 10]])
		const unmountFirst = first.mountEffect(effect)
		const unmountSecond = second.mountEffect(effect)
		await flushMicrotask()
		first.send(source, 1)
		await flushMicrotask()
		unmountFirst()
		const unmountRemount = first.mountEffect(effect)
		await flushMicrotask()
		second.send(source, 11)
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([
			[0, undefined],
			[10, undefined],
			[1, 0],
			[1, undefined],
			[11, 10],
		])
		unmountRemount()
		unmountSecond()
	})

	it('uses the mounted child store for direct calls to factory effect bodies', async () => {
		const source = primitiveAtom(1)
		const runs = vi.fn()
		const effect = effectAtom(
			(read) => read(source),
			(next, _last, read) => runs(next, read(source)),
		)
		const first = createStore([[source, 2]])
		const second = createStore([[source, 3]])
		let unmount = noop
		effect.body(first.peek, first.send, (child) => {
			unmount = second.mountEffect(child)
		})
		await flushMicrotask()
		expect(runs.mock.calls).toEqual([[3, 3]])
		unmount()
	})

	it('uses the supplied child reader for direct calls without a store', () => {
		const source = primitiveAtom(1)
		const runs = vi.fn()
		const effect = effectAtom(
			(read) => read(source),
			(next, _last, read) => runs(next, read(source)),
		)
		const outer = createStore([[source, 2]])
		const inner = createStore([[source, 3]])
		effect.body(outer.peek, outer.send, (child) => {
			child.body(inner.peek, inner.send, () => {})
		})
		expect(runs.mock.calls).toEqual([[3, 3]])
	})

	it('invokes a replaced effect body with its receiver and three operations', async () => {
		const original = vi.fn()
		const replacement = vi.fn(function (
			this: EffectAtom,
			...args: Parameters<EffectAtom['body']>
		) {
			expect(this).toBe(effect)
			expect(args).toHaveLength(3)
		})
		const effect = effectAtom(() => 1, original)
		effect.body = replacement
		const store = createStore()
		const unmount = store.mountEffect(effect)
		await flushMicrotask()
		expect(replacement).toHaveBeenCalledOnce()
		expect(original).not.toHaveBeenCalled()
		unmount()
	})

	it.each([false, true])(
		'tracks only the tracker with a copied effect: %s',
		async (copied) => {
			const source = primitiveAtom(1)
			const events: string[] = []
			const detail = primitiveAtom(2, {
				onMount: () => {
					events.push('mount detail')
					return () => events.push('release detail')
				},
			})
			let deferredRead: () => number = () => 0
			const child = effectAtom(() => {
				events.push('child')
				return () => events.push('release child')
			})
			const effect = effectAtom(
				(read) => read(source),
				(next, last, read, _write, mountEffect) => {
					events.push(`${next}/${last}/${read(detail)}`)
					deferredRead = () => read(detail)
					mountEffect(child)
					return () => events.push('cleanup')
				},
			)
			const store = createStore()
			const unmount = store.mountEffect(copied ? { ...effect } : effect)
			await flushMicrotask()
			store.send(detail, 3)
			await flushMicrotask()
			expect(deferredRead()).toBe(3)
			expect(events).toEqual(['1/undefined/2', 'child'])
			store.send(detail, 4)
			await flushMicrotask()
			expect(events).toEqual(['1/undefined/2', 'child'])
			store.send(source, 2)
			await flushMicrotask()
			unmount()
			expect(events).toEqual([
				'1/undefined/2',
				'child',
				'cleanup',
				'release child',
				'2/1/4',
				'child',
				'release child',
				'cleanup',
			])
		},
	)
})
