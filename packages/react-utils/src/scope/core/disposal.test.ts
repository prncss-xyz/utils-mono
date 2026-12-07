import { describe, expect, it, vi } from 'vitest'

import { flushMicrotask } from '../../utils.testing'
import { derivedScope, primitiveScope, ScopeContext, ScopeStore } from '../core'

describe('store disposal', () => {
	it('retains dependency-free derived effects until store disposal', async () => {
		const lifecycle: string[] = []
		const dependency = derivedScope(
			() => 'value',
			() => () => {
				lifecycle.push('dependency')
			},
		)
		const dependent = derivedScope(
			(read) => read(dependency),
			() => () => {
				lifecycle.push('dependent')
			},
		)
		const store = new ScopeStore()
		const unmountStore = store.mountStore()
		const context = ScopeContext.init()
		const instance = store.resolve(context, dependent)
		const unmount = store.mount(instance)
		await flushMicrotask()
		unmount()
		await flushMicrotask()
		expect(lifecycle).toEqual([])
		expect(store.resolve(context, dependent)).toBe(instance)
		unmountStore()
		unmountStore()
		await flushMicrotask()
		expect(lifecycle).toEqual(['dependent', 'dependency'])
		expect(() => store.resolve(context, dependent)).toThrow('unmounted store')
	})

	it('disposes active graphs before late consumer releases', async () => {
		const cleanup = vi.fn()
		const scope = primitiveScope(() => cleanup)
		const store = new ScopeStore()
		const unmountStore = store.mountStore()
		const context = ScopeContext.init().childScope(scope, 'value')
		const unmount = store.mount(store.resolve(context, scope))
		await flushMicrotask()
		unmountStore()
		await flushMicrotask()
		unmount()
		await flushMicrotask()
		expect(cleanup).toHaveBeenCalledTimes(1)
	})

	it('cancels pending mounts on disposal', async () => {
		const start = vi.fn()
		const store = new ScopeStore()
		const unmountStore = store.mountStore()
		store.mount(
			store.resolve(
				ScopeContext.init(),
				derivedScope(() => 'value', start),
			),
		)
		unmountStore()
		await flushMicrotask()
		expect(start).not.toHaveBeenCalled()
	})
})
