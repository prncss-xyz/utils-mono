import { describe, expect, it, vi } from 'vitest'

import {
	derivedAtom,
	effectAtom,
	hydrate,
	primitiveAtom,
	type EffectAtom,
	type MountEffect,
	type Read,
} from '..'
import { createStore, flushMicrotask } from '../utils.testing'

describe('effect atoms', () => {
	it('cleans up before reversing old children and releases dropped direct reads after the body and its children', async () => {
		const events: string[] = []
		const flag = primitiveAtom(true)
		function resource(name: string) {
			return primitiveAtom(1, {
				onMount: () => {
					events.push(`mount ${name}`)
					return () => events.push(`unmount ${name}`)
				},
			})
		}
		const first = resource('first')
		const second = resource('second')
		function child(name: string) {
			return effectAtom(() => {
				events.push(`child ${name}`)
				return () => events.push(`release ${name}`)
			})
		}
		const a = child('a')
		const b = child('b')
		const effect = effectAtom(
			(read) => read(read(flag) ? first : second),
			(_next, _last, _read, _write, mountEffect) => {
				events.push('body')
				mountEffect(a)
				mountEffect(b)
				return () => events.push('cleanup')
			},
		)
		const store = createStore()
		const unmount = store.mountEffect(effect)
		await flushMicrotask()
		expect(events).toEqual(['mount first', 'body', 'child a', 'child b'])
		events.length = 0
		store.send(flag, false)
		await flushMicrotask()
		expect(events).toEqual([
			'cleanup',
			'release b',
			'release a',
			'mount second',
			'body',
			'child a',
			'child b',
			'unmount first',
		])
		events.length = 0
		unmount()
		expect(events).toEqual([
			'release b',
			'release a',
			'cleanup',
			'unmount second',
		])
	})

	it('releases onMount children in reverse order before the owner cleanup', async () => {
		const events: string[] = []
		function child(name: string) {
			return effectAtom(() => {
				events.push(name)
				return () => events.push(`~${name}`)
			})
		}
		const firstChild = child('a')
		const owner = primitiveAtom(0, {
			onMount: (_read, _write, mountEffect) => {
				mountEffect(firstChild)
				mountEffect(child('b'))
				return () => events.push('owner cleanup')
			},
		})
		const store = createStore()
		const unsubscribe = store.subscribe(owner, () => {})
		await flushMicrotask()
		expect(events).toEqual(['a', 'b'])
		unsubscribe()
		expect(events).toEqual(['a', 'b', '~b', '~a', 'owner cleanup'])
		events.length = 0
		const unmountChild = store.mountEffect(firstChild)
		await flushMicrotask()
		expect(events).toEqual(['a'])
		unmountChild()
		expect(events).toEqual(['a', '~a'])
	})

	it('shares one instance across independent idempotent external and owner references', async () => {
		const count = primitiveAtom(0)
		const cleanup = vi.fn()
		const body = vi.fn((read: Read) => {
			read(count)
			return cleanup
		})
		const effect = effectAtom(body)
		const owner = primitiveAtom(0, {
			onMount: (_read, _write, mountEffect) => {
				mountEffect(effect)
				mountEffect(effect)
			},
		})
		const store = createStore()
		const unmountFirst = store.mountEffect(effect)
		await flushMicrotask()
		expect(body).toHaveBeenCalledOnce()
		expect(body).toHaveBeenCalledWith(expect.any(Function))
		const unmountSecond = store.mountEffect(effect)
		const unsubscribeSubscription = store.subscribe(owner, () => {})
		await flushMicrotask()
		expect(body).toHaveBeenCalledOnce()
		store.send(count, 1)
		await flushMicrotask()
		expect(body).toHaveBeenCalledTimes(2)
		expect(cleanup).toHaveBeenCalledOnce()
		unmountFirst()
		unmountFirst()
		unmountSecond()
		unmountSecond()
		expect(cleanup).toHaveBeenCalledOnce()
		unsubscribeSubscription()
		unsubscribeSubscription()
		expect(cleanup).toHaveBeenCalledTimes(2)
	})

	it.each(['onMount', 'effect'] as const)(
		'rejects mountEffect after %s returns and from cleanup',
		async (kind) => {
			let captured: MountEffect = () => {}
			const child = effectAtom(() => {})
			function body(_read: Read, _write: unknown, mountEffect: MountEffect) {
				captured = mountEffect
				return () => expect(() => mountEffect(child)).toThrow('synchronously')
			}
			const store = createStore()
			const dispose =
				kind === 'effect'
					? store.mountEffect(
							effectAtom(
								() => undefined,
								(_next, _last, read, write, mountEffect) =>
									body(read, write, mountEffect),
							),
						)
					: store.subscribe(primitiveAtom(0, { onMount: body }), () => {})
			await flushMicrotask()
			expect(() => captured(child)).toThrow('synchronously')
			dispose()
		},
	)

	it('releases a resource dropped below an unchanged direct dependency', async () => {
		const events: string[] = []
		const flag = primitiveAtom(true)
		const resource = primitiveAtom(0, {
			onMount: () => {
				events.push('resource')
				return () => events.push('resource cleanup')
			},
		})
		const middle = derivedAtom((read) => (read(flag) ? read(resource) * 0 : 0))
		const body = vi.fn((read: Read) => {
			read(middle)
			return () => events.push('effect cleanup')
		})
		const store = createStore()
		const unmount = store.mountEffect(effectAtom(body))
		await flushMicrotask()
		store.send(flag, false)
		await flushMicrotask()
		expect(body).toHaveBeenCalledOnce()
		expect(events).toEqual(['resource', 'resource cleanup'])
		unmount()
		expect(events).toEqual(['resource', 'resource cleanup', 'effect cleanup'])
	})

	it('releases a resource relinked below the formerly retained orphan', async () => {
		const events: string[] = []
		const gate = primitiveAtom(true)
		const sel = primitiveAtom(false)
		const resource = primitiveAtom(0, {
			onMount: () => {
				events.push('resource')
				return () => events.push('resource cleanup')
			},
		})
		const middle = derivedAtom((read) => (read(sel) ? read(resource) * 0 : 0))
		const top = derivedAtom((read) => (read(gate) ? read(middle) : 0))
		const body = vi.fn((read: Read) => {
			read(top)
			return () => events.push('effect cleanup')
		})
		const store = createStore()
		const unmount = store.mountEffect(effectAtom(body))
		await flushMicrotask()
		store.send(gate, false)
		await flushMicrotask()
		store.send(sel, true)
		await flushMicrotask()
		store.send(gate, true)
		await flushMicrotask()
		store.send(sel, false)
		await flushMicrotask()
		expect(body).toHaveBeenCalledOnce()
		expect(events).toEqual(['resource', 'resource cleanup'])
		unmount()
		expect(events).toEqual(['resource', 'resource cleanup', 'effect cleanup'])
	})

	it.each([
		[
			'peek',
			(store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				store.peek(effect as never),
		],
		[
			'send',
			(store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				store.send(effect as never),
		],
		[
			'resolve',
			(store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				store.resolve(effect as never),
		],
		[
			'subscribe',
			(store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				store.subscribe(effect as never, () => {}),
		],
		[
			'hydrate',
			(_store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				hydrate(effect as never),
		],
		[
			'raw hydration',
			(_store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				createStore([[effect] as never]),
		],
		[
			'getter',
			(store: ReturnType<typeof createStore>, effect: EffectAtom) =>
				store.peek(derivedAtom((read) => read(effect as never))),
		],
	] as const)('rejects an untyped effect passed to %s', (_name, access) => {
		expect(() =>
			access(
				createStore(),
				effectAtom(() => {}),
			),
		).toThrow('effect atoms have no value')
	})
})
