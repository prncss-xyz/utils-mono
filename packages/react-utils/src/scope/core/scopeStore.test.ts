import { describe, expect, it } from 'vitest'

import { flushMicrotask } from '../../utils.testing'
import { derivedScope, primitiveScope, ScopeContext, ScopeStore } from '../core'

describe('ScopeStore', () => {
	it('caches conditional dependencies declared before the branch selector', () => {
		const InputA = primitiveScope<string>()
		const InputB = primitiveScope<string>()
		const Mode = primitiveScope<'a' | 'b'>()
		const Selected = derivedScope((read) => {
			const mode = read(Mode)
			return mode === 'a' ? read(InputA) : read(InputB)
		})
		const store = new ScopeStore()
		const contextA = ScopeContext.init()
			.childScope(InputA, 'apple')
			.childScope(InputB, 'banana')
			.childScope(Mode, 'a')
		const contextB = contextA.childScope(Mode, 'b')

		const instanceA = store.resolve(contextA, Selected)
		expect(instanceA.value).toBe('apple')
		const instanceB = store.resolve(contextB, Selected)
		expect(instanceB.value).toBe('banana')
		expect(store.resolve(contextA, Selected)).toBe(instanceA)
		expect(store.resolve(contextB, Selected)).toBe(instanceB)
	})

	it('distinguishes an undefined binding from a missing required binding', () => {
		const input = primitiveScope<string | undefined>()
		const derived = derivedScope((read) => read(input))
		const store = new ScopeStore()
		const context = ScopeContext.init()
		const provided = context.childScope(input, undefined)
		const instance = store.resolve(provided, derived)
		expect(instance.value).toBeUndefined()
		expect(() => store.resolve(context, derived)).toThrow('not provided')
		expect(store.resolve(provided, derived)).toBe(instance)
	})

	it('cleans up every dependent before a shared dependency', async () => {
		const lifecycle: string[] = []
		const place = primitiveScope<string>((value) => () => {
			lifecycle.push(value)
		})
		const color = primitiveScope<string>(() => () => {
			lifecycle.push('color')
		})
		const description = derivedScope(
			(read) => `${read(color)}:${read(place)}`,
			(value) => () => {
				lifecycle.push(value)
			},
		)
		const store = new ScopeStore()
		const outer = ScopeContext.init()
			.childScope(color, 'blue')
			.childScope(place, 'outer')
		const inner = outer.childScope(place, 'inner')
		const unmountOuter = store.mount(store.resolve(outer, description))
		const unmountInner = store.mount(store.resolve(inner, description))
		await flushMicrotask()
		unmountOuter()
		unmountInner()
		await flushMicrotask()

		expect(lifecycle).toHaveLength(5)
		for (const value of ['outer', 'inner']) {
			expect(lifecycle.indexOf(`blue:${value}`)).toBeLessThan(
				lifecycle.indexOf('color'),
			)
			expect(lifecycle.indexOf(`blue:${value}`)).toBeLessThan(
				lifecycle.indexOf(value),
			)
		}
	})

	it('tracks distinct instances of the same derived scope sharing a dependency', async () => {
		const place = primitiveScope<string>()
		const color = primitiveScope<string>()
		const description = derivedScope(
			(read) => `${read(color)} in ${read(place)}`,
		)
		const store = new ScopeStore()
		const outer = ScopeContext.init()
			.childScope(color, 'blue')
			.childScope(place, 'outer')
		const inner = outer.childScope(place, 'inner')
		const outerInstance = store.resolve(outer, description)
		const innerInstance = store.resolve(inner, description)
		const colorInstance = store.resolve(outer, color)

		expect(colorInstance.subs).toEqual(new Set([outerInstance, innerInstance]))

		const unmountOuter = store.mount(outerInstance)
		const unmountInner = store.mount(innerInstance)
		await flushMicrotask()
		unmountOuter()
		unmountInner()
		await flushMicrotask()

		expect(colorInstance.subs.size).toBe(0)
		expect(store.resolve(outer, description)).not.toBe(outerInstance)
		expect(store.resolve(inner, description)).not.toBe(innerInstance)
	})

	it('mounts dependencies before dependents and unmounts them in reverse order', async () => {
		const lifecycle: string[] = []
		const dependency = primitiveScope(() => {
			lifecycle.push('mount dependency')
			return () => lifecycle.push('unmount dependency')
		})
		const dependent = derivedScope(
			(read) => read(dependency),
			() => {
				lifecycle.push('mount dependent')
				return () => lifecycle.push('unmount dependent')
			},
		)
		const store = new ScopeStore()
		const context = ScopeContext.init().childScope(dependency, 'value')
		const instance = store.resolve(context, dependent)

		const unmount = store.mount(instance)
		await flushMicrotask()
		unmount()
		await flushMicrotask()

		expect(lifecycle).toEqual([
			'mount dependency',
			'mount dependent',
			'unmount dependent',
			'unmount dependency',
		])
	})

	it('removes an unmounted primitive instance from the cache', async () => {
		const scope = primitiveScope<string>()
		const store = new ScopeStore()
		const context = ScopeContext.init().childScope(scope, 'value')
		const instance = store.resolve(context, scope)

		const unmount = store.mount(instance)
		await flushMicrotask()
		unmount()
		await flushMicrotask()

		expect(store.resolve(context, scope)).not.toBe(instance)
	})

	it('removes every transitive dependent of an unmounted primitive instance', async () => {
		const scope = primitiveScope<string>()
		const dependent = derivedScope((read) => read(scope).toUpperCase())
		const transitive = derivedScope((read) => `${read(dependent)}!`)
		const store = new ScopeStore()
		const context = ScopeContext.init().childScope(scope, 'value')
		const scopeInstance = store.resolve(context, scope)
		const dependentInstance = store.resolve(context, dependent)
		const transitiveInstance = store.resolve(context, transitive)

		const unmount = store.mount(transitiveInstance)
		await flushMicrotask()
		unmount()
		await flushMicrotask()

		expect(store.resolve(context, scope)).not.toBe(scopeInstance)
		expect(store.resolve(context, dependent)).not.toBe(dependentInstance)
		expect(store.resolve(context, transitive)).not.toBe(transitiveInstance)
	})

	it('preserves entries belonging to another primitive scope instance', async () => {
		const scope = primitiveScope<string>()
		const dependent = derivedScope((read) => read(scope).toUpperCase())
		const store = new ScopeStore()
		const firstContext = ScopeContext.init().childScope(scope, 'first')
		const secondContext = ScopeContext.init().childScope(scope, 'second')
		const firstInstance = store.resolve(firstContext, dependent)
		const secondInstance = store.resolve(secondContext, dependent)

		const unmountFirst = store.mount(firstInstance)
		const unmountSecond = store.mount(secondInstance)
		await flushMicrotask()
		unmountFirst()
		await flushMicrotask()

		expect(store.resolve(firstContext, dependent)).not.toBe(firstInstance)
		expect(store.resolve(secondContext, dependent)).toBe(secondInstance)

		unmountSecond()
		await flushMicrotask()

		expect(store.resolve(secondContext, dependent)).not.toBe(secondInstance)
	})

	it('removes shared dependents only once', async () => {
		const scope = primitiveScope<string>()
		const left = derivedScope((read) => read(scope).toUpperCase())
		const right = derivedScope((read) => read(scope).toLowerCase())
		const shared = derivedScope((read) => `${read(left)}:${read(right)}`)
		const store = new ScopeStore()
		const context = ScopeContext.init().childScope(scope, 'Value')
		const instance = store.resolve(context, shared)

		const unmount = store.mount(instance)
		await flushMicrotask()
		unmount()
		await flushMicrotask()

		expect(store.resolve(context, shared)).not.toBe(instance)
	})
})
