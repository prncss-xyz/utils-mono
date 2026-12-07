import { describe, expect, it, vi } from 'vitest'

import { flushMicrotask } from '../../utils.testing'
import { derivedScope, primitiveScope, ScopeContext, ScopeStore } from '../core'

describe('conditional scope dependencies', () => {
	it.each([
		{ warm: false, firstMode: 'a' as const },
		{ warm: false, firstMode: 'b' as const },
		{ warm: true, firstMode: 'a' as const },
		{ warm: true, firstMode: 'b' as const },
	])(
		'resolves nested branches with warm=$warm, firstMode=$firstMode',
		({ warm, firstMode }) => {
			const inputA = primitiveScope<string>()
			const inputB = primitiveScope<string>()
			const mode = primitiveScope<'a' | 'b'>()
			const getA = vi.fn((value: string) => value.toUpperCase())
			const getB = vi.fn((value: string) => value.toUpperCase())
			const serviceA = derivedScope((read) => getA(read(inputA)))
			const serviceB = derivedScope((read) => getB(read(inputB)))
			const selector = derivedScope((read) => read(mode))
			const selected = derivedScope((read) =>
				read(selector) === 'a' ? read(serviceA) : read(serviceB),
			)
			const wrapped = derivedScope((read) => `selected: ${read(selected)}`)
			const store = new ScopeStore()
			const contextA = ScopeContext.init()
				.childScope(inputA, 'apple')
				.childScope(inputB, 'banana')
				.childScope(mode, 'a')
			const contextB = contextA.childScope(mode, 'b')
			if (warm) {
				store.resolve(contextA, serviceA)
				store.resolve(contextB, serviceB)
				store.resolve(contextA, selector)
				store.resolve(contextB, selector)
			}
			const firstContext = firstMode === 'a' ? contextA : contextB
			const secondContext = firstMode === 'a' ? contextB : contextA
			const first = store.resolve(firstContext, wrapped)
			expect(first.value).toBe(
				firstMode === 'a' ? 'selected: APPLE' : 'selected: BANANA',
			)
			const second = store.resolve(secondContext, wrapped)
			expect(second.value).toBe(
				firstMode === 'a' ? 'selected: BANANA' : 'selected: APPLE',
			)
			expect(second).not.toBe(first)
			expect(store.resolve(firstContext, wrapped)).toBe(first)
			expect(store.resolve(secondContext, wrapped)).toBe(second)
			expect(getA).toHaveBeenCalledTimes(1)
			expect(getB).toHaveBeenCalledTimes(1)
		},
	)

	it('deduplicates repeated direct and transitive reads while retaining branch identity', async () => {
		const mode = primitiveScope<'a' | 'b'>()
		const input = primitiveScope<string>()
		const cleanup = vi.fn()
		const mount = vi.fn(() => cleanup)
		const shared = derivedScope((read) => read(input), mount)
		const selected = derivedScope((read) => {
			const branch = read(mode)
			const first = read(shared)
			const direct = read(input)
			const second = read(shared)
			return `${branch}:${first}:${direct}:${second}:${read(mode)}`
		})
		const store = new ScopeStore()
		const contextA = ScopeContext.init()
			.childScope(input, 'apple')
			.childScope(mode, 'a')
		const contextB = contextA.childScope(mode, 'b')
		const instanceA = store.resolve(contextA, selected)
		const instanceB = store.resolve(contextB, selected)
		expect(instanceA.value).toBe('a:apple:apple:apple:a')
		expect(instanceB.value).toBe('b:apple:apple:apple:b')
		expect(store.resolve(contextA, selected)).toBe(instanceA)
		expect(store.resolve(contextB, selected)).toBe(instanceB)
		const sharedInstance = store.resolve(contextA, shared)
		const unmountA = store.mount(instanceA)
		const unmountB = store.mount(instanceB)
		await flushMicrotask()
		expect(sharedInstance.mountCount).toBe(2)
		expect(mount).toHaveBeenCalledTimes(1)
		unmountA()
		await flushMicrotask()
		expect(sharedInstance.mountCount).toBe(1)
		expect(cleanup).not.toHaveBeenCalled()
		unmountB()
		await flushMicrotask()
		expect(sharedInstance.mountCount).toBe(0)
		expect(cleanup).toHaveBeenCalledTimes(1)
	})

	it.each(['short', 'long'] as const)(
		'caches different dependency path lengths starting with %s',
		(firstMode) => {
			const input = primitiveScope<string>()
			const mode = primitiveScope<'short' | 'long'>()
			const selected = derivedScope((read) =>
				read(mode) === 'short' ? 'constant' : read(input),
			)
			const store = new ScopeStore()
			const shortContext = ScopeContext.init()
				.childScope(input, 'apple')
				.childScope(mode, 'short')
			const longContext = shortContext.childScope(mode, 'long')
			const firstContext = firstMode === 'short' ? shortContext : longContext
			const secondContext = firstMode === 'short' ? longContext : shortContext
			const first = store.resolve(firstContext, selected)
			expect(first.value).toBe(firstMode === 'short' ? 'constant' : 'apple')
			const second = store.resolve(secondContext, selected)
			expect(second.value).toBe(firstMode === 'short' ? 'apple' : 'constant')
			expect(store.resolve(firstContext, selected)).toBe(first)
			expect(store.resolve(secondContext, selected)).toBe(second)
			const shortInstance = firstMode === 'short' ? first : second
			expect(
				store.resolve(shortContext.childScope(input, 'pear'), selected),
			).toBe(shortInstance)
		},
	)

	it('evicts an inactive branch while preserving the mounted alternative', async () => {
		const inputA = primitiveScope<string>()
		const inputB = primitiveScope<string>()
		const mode = primitiveScope<'a' | 'b'>()
		const cleanupA = vi.fn()
		const cleanupB = vi.fn()
		const mountA = vi.fn(() => cleanupA)
		const mountB = vi.fn(() => cleanupB)
		const serviceA = derivedScope((read) => read(inputA), mountA)
		const serviceB = derivedScope((read) => read(inputB), mountB)
		const selected = derivedScope((read) =>
			read(mode) === 'a' ? read(serviceA) : read(serviceB),
		)
		const store = new ScopeStore()
		const contextA = ScopeContext.init()
			.childScope(inputA, 'apple')
			.childScope(mode, 'a')
		const contextB = ScopeContext.init()
			.childScope(inputB, 'banana')
			.childScope(mode, 'b')
		const instanceA = store.resolve(contextA, selected)
		const unmountA = store.mount(instanceA)
		await flushMicrotask()
		expect(mountA).toHaveBeenCalledTimes(1)
		expect(mountB).not.toHaveBeenCalled()
		const instanceB = store.resolve(contextB, selected)
		const unmountB = store.mount(instanceB)
		await flushMicrotask()
		expect(mountB).toHaveBeenCalledTimes(1)
		unmountA()
		await flushMicrotask()
		expect(cleanupA).toHaveBeenCalledTimes(1)
		expect(cleanupB).not.toHaveBeenCalled()
		expect(store.resolve(contextB, selected)).toBe(instanceB)
		const recreatedA = store.resolve(contextA, selected)
		expect(recreatedA).not.toBe(instanceA)
		expect(recreatedA.value).toBe('apple')
		unmountB()
		await flushMicrotask()
		expect(cleanupB).toHaveBeenCalledTimes(1)
		expect(store.resolve(contextA, selected)).toBe(recreatedA)
	})

	it.each(['a', 'b'] as const)(
		'does not require inactive branch inputs starting with %s',
		(firstMode) => {
			const inputA = primitiveScope<string>()
			const inputB = primitiveScope<string>()
			const mode = primitiveScope<'a' | 'b'>()
			const selected = derivedScope((read) =>
				read(mode) === 'a' ? read(inputA) : read(inputB),
			)
			const store = new ScopeStore()
			const contextA = ScopeContext.init()
				.childScope(inputA, 'apple')
				.childScope(mode, 'a')
			const contextB = ScopeContext.init()
				.childScope(inputB, 'banana')
				.childScope(mode, 'b')
			const firstContext = firstMode === 'a' ? contextA : contextB
			const secondContext = firstMode === 'a' ? contextB : contextA
			const first = store.resolve(firstContext, selected)
			expect(first.value).toBe(firstMode === 'a' ? 'apple' : 'banana')
			const second = store.resolve(secondContext, selected)
			expect(second.value).toBe(firstMode === 'a' ? 'banana' : 'apple')
			expect(store.resolve(firstContext, selected)).toBe(first)
			expect(store.resolve(secondContext, selected)).toBe(second)
		},
	)
})
