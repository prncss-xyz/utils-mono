import { describe, expect, it, vi } from 'vitest'

import { effectAtom, primitiveAtom, type EffectAtom } from '..'
import { noop } from '../../../functions'
import { createStore, flushMicrotask } from '../utils.testing'

describe('effect atoms', () => {
	it('keeps a resource mounted when an effect body disposes and reads it', async () => {
		const events: string[] = []
		const resource = primitiveAtom(0, {
			onMount: () => {
				events.push('mount')
				return () => events.push('unmount')
			},
		})
		const store = createStore()
		const unsubscribe = store.subscribe(resource, () => {})
		const unmount = store.mountEffect(
			effectAtom((read) => {
				unsubscribe()
				read(resource)
			}),
		)
		await flushMicrotask()
		expect(events).toEqual(['mount'])
		unmount()
		expect(events).toEqual(['mount', 'unmount'])
	})

	it('keeps a resource mounted when a shared effect disposes and reads it', async () => {
		const events: string[] = []
		const resource = primitiveAtom(0, {
			onMount: () => {
				events.push('mount')
				return () => events.push('unmount')
			},
		})
		const store = createStore()
		const unsubscribe = store.subscribe(resource, () => {})
		const shared = effectAtom((read) => {
			unsubscribe()
			read(resource)
		})
		const left: EffectAtom = {
			type: 'effect',
			body: (_read, _write, mountEffect) => mountEffect(shared),
		}
		const right: EffectAtom = {
			type: 'effect',
			body: (_read, _write, mountEffect) => mountEffect(shared),
		}
		const owner: EffectAtom = {
			type: 'effect',
			body: (_read, _write, mountEffect) => {
				mountEffect(left)
				mountEffect(right)
			},
		}
		const unmount = store.mountEffect(owner)
		await flushMicrotask()
		expect(events).toEqual(['mount'])
		unmount()
		expect(events).toEqual(['mount', 'unmount'])
	})

	it('keeps a resource mounted when an effect cleanup disposes and reads it', async () => {
		const events: string[] = []
		const source = primitiveAtom(0)
		const resource = primitiveAtom(0, {
			onMount: () => {
				events.push('mount')
				return () => events.push('unmount')
			},
		})
		const store = createStore()
		const unsubscribe = store.subscribe(resource, () => {})
		const unmount = store.mountEffect(
			effectAtom((read) => {
				read(source)
				return () => {
					unsubscribe()
					read(resource)
				}
			}),
		)
		await flushMicrotask()
		store.send(source, 1)
		await flushMicrotask()
		expect(events).toEqual(['mount', 'unmount'])
		unmount()
	})

	it('disposes a setup released during its own body', async () => {
		let unmount = noop
		const cleanup = vi.fn()
		const store = createStore()
		unmount = store.mountEffect(
			effectAtom(() => {
				unmount()
				return cleanup
			}),
		)
		await flushMicrotask()
		expect(cleanup).toHaveBeenCalledOnce()
	})

	it('does not repeat a cleanup that releases its effect during rerun', async () => {
		const source = primitiveAtom(0)
		const body = vi.fn()
		const cleanup = vi.fn(() => unmount())
		const store = createStore()
		const unmount = store.mountEffect(
			effectAtom((read) => {
				read(source)
				body()
				return cleanup
			}),
		)
		await flushMicrotask()
		store.send(source, 1)
		await flushMicrotask()
		expect(body).toHaveBeenCalledOnce()
		expect(cleanup).toHaveBeenCalledOnce()
	})

	it('retains the new run cleanup when the old body releases and remounts itself', async () => {
		const store = createStore()
		const cleanups: ReturnType<typeof vi.fn>[] = []
		let unmount = noop
		let reenter = true
		const effect: EffectAtom = effectAtom(() => {
			if (reenter) {
				reenter = false
				unmount()
				unmount = store.mountEffect(effect)
			}
			const cleanup = vi.fn()
			cleanups.push(cleanup)
			return cleanup
		})
		unmount = store.mountEffect(effect)
		await flushMicrotask()
		expect(cleanups).toHaveLength(2)
		expect(cleanups[0]).toHaveBeenCalledOnce()
		expect(cleanups[1]).not.toHaveBeenCalled()
		unmount()
		expect(cleanups[1]).toHaveBeenCalledOnce()
	})
})
