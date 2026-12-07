import { describe, expect, it, vi } from 'vitest'

import { flushMicrotask } from '../../utils.testing'
import { derivedScope, ScopeContext, ScopeStore } from '../core'

describe('store ownership', () => {
	it('coalesces effect replay without cleaning retained scopes', async () => {
		const cleanup = vi.fn()
		const start = vi.fn(() => cleanup)
		const store = new ScopeStore()
		const context = ScopeContext.init()
		const scope = derivedScope(() => 'value', start)
		const instance = store.resolve(context, scope)
		const unmountStore = store.mountStore()
		const unmount = store.mount(instance)
		await flushMicrotask()
		unmount()
		unmountStore()
		const unmountAgain = store.mountStore()
		const unmountInstance = store.mount(instance)
		await flushMicrotask()
		expect(start).toHaveBeenCalledTimes(1)
		expect(cleanup).not.toHaveBeenCalled()
		expect(store.resolve(context, scope)).toBe(instance)
		unmountInstance()
		unmountAgain()
		await flushMicrotask()
		expect(cleanup).toHaveBeenCalledTimes(1)
		expect(() => store.mountStore()).toThrow('unmounted store')
	})

	it('waits for every owner and releases each owner once', async () => {
		const store = new ScopeStore()
		const first = store.mountStore()
		const second = store.mountStore()
		first()
		first()
		await flushMicrotask()
		expect(() =>
			store.resolve(
				ScopeContext.init(),
				derivedScope(() => 'value'),
			),
		).not.toThrow()
		second()
		await flushMicrotask()
		expect(() => store.mountStore()).toThrow('unmounted store')
	})
})
