import { describe, expect, it } from 'vitest'

import { derivedAtom, effectAtom, primitiveAtom, type EffectAtom } from '..'
import { flush } from '../flush'
import { createStore, inspect } from '../utils.testing'

function manualStore() {
	const store = createStore()
	const state = inspect(store)
	state.scheduleFlush = () => {}
	return { store, flush: () => flush(state) }
}

describe('effect atoms', () => {
	it('rejects a cycle closed by a nested mount', () => {
		const { store, flush } = manualStore()
		const first: EffectAtom = effectAtom(
			() => undefined,
			(_next, _last, _read, _write, mountEffect) => mountEffect(second),
		)
		const second = effectAtom(
			() => undefined,
			(_next, _last, _read, _write, mountEffect) => mountEffect(first),
		)
		store.mountEffect(first)
		expect(flush).toThrow('cyclic effect ownership')
	})

	it('rejects a mount cycle through an effect read and onMount', () => {
		const { store, flush } = manualStore()
		const first: EffectAtom = effectAtom(
			() => undefined,
			(_next, _last, _read, _write, mountEffect) => mountEffect(second),
		)
		const second = effectAtom((read) => {
			read(resource)
		})
		const resource = primitiveAtom(0, {
			onMount: (_read, _write, mountEffect) => mountEffect(first),
		})
		store.mountEffect(first)
		expect(flush).toThrow('cyclic effect ownership')
	})

	it.each([false, true])(
		'rejects an ownership cycle closed by a tracked read (indirect: %s)',
		(indirect) => {
			const { store, flush } = manualStore()
			const owner = primitiveAtom(0, {
				onMount: (_read, _write, mountEffect) => mountEffect(effect),
			})
			const bridge = derivedAtom((read) => read(owner))
			const effect = effectAtom((read) => {
				if (indirect) read(bridge)
				else read(owner)
			})
			store.subscribe(owner, () => {})
			expect(flush).toThrow('cyclic effect ownership')
		},
	)

	it('rejects untyped value atoms passed to mountEffect', () => {
		const { store, flush } = manualStore()
		const value = primitiveAtom(0)
		expect(() => store.mountEffect(value as never)).toThrow(
			'requires an effect atom',
		)
		store.mountEffect(
			effectAtom(
				() => undefined,
				(_next, _last, _read, _write, mountEffect) =>
					mountEffect(value as never),
			),
		)
		expect(flush).toThrow('requires an effect atom')
	})
})
