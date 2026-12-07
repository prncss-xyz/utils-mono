import { describe, expect, it } from 'vitest'

import { derivedAtom, effectAtom, primitiveAtom, type EffectAtom } from '..'
import { noop } from '../../../functions'
import { createStore, flushMicrotask } from '../utils.testing'
import { logUnmount, logMountCycle, mountWriter } from './helpers.testing'

describe('mount order within a flush', () => {
	describe('deferred teardown', () => {
		function owning(events: string[], effect: EffectAtom, name: string) {
			return primitiveAtom(0, {
				onMount: (_read, _write, mountEffect) => {
					mountEffect(effect)
					return () => events.push(name)
				},
			})
		}
		function logSelection(
			events: string[],
			sel: ReturnType<typeof primitiveAtom<boolean>>,
		) {
			return effectAtom(
				(read) => read(sel),
				(selected) => {
					events.push(`setup ${selected}`)
					return () => events.push(`cleanup ${selected}`)
				},
			)
		}
		function mountWriteOwner(
			events: string[],
			sel: ReturnType<typeof primitiveAtom<boolean>>,
		) {
			return primitiveAtom(0, {
				onMount: (_read, write, mountEffect) => {
					mountEffect(logSelection(events, sel))
					write(sel, true)
					return () => events.push('owner')
				},
			})
		}
		function selectedReader(
			sel: ReturnType<typeof primitiveAtom<boolean>>,
			atom: ReturnType<typeof primitiveAtom<number>>,
		) {
			return effectAtom(
				(read) => (read(sel) ? read(atom) : 0),
				() => {},
			)
		}

		it('does not rerun a child effect of an owner released in the flush', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const owner = owning(events, logSelection(events, sel), 'owner')
			const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
			const store = createStore()
			store.subscribe(root, () => {})
			await flushMicrotask()
			events.length = 0
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual(['cleanup false', 'owner'])
		})

		it('does not run a child effect whose owner a mount write releases before its first run', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const owner = mountWriteOwner(events, sel)
			const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
			const store = createStore()
			store.subscribe(root, () => {})
			await flushMicrotask()

			expect(events).toEqual(['owner'])
		})

		it('does not rerun a child effect whose cleanup releases its owner', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			let unsubscribe = noop
			const owner = owning(
				events,
				effectAtom(
					(read) => read(sel),
					(selected) => {
						events.push(`setup ${selected}`)
						return () => {
							events.push(`cleanup ${selected}`)
							unsubscribe()
						}
					},
				),
				'owner',
			)
			const root = derivedAtom((read) => read(owner))
			const store = createStore()
			unsubscribe = store.subscribe(root, () => {})
			await flushMicrotask()
			events.length = 0
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual(['cleanup false', 'owner'])
		})

		it.each<{
			name: string
			owned: (
				events: string[],
				sel: ReturnType<typeof primitiveAtom<boolean>>,
			) => EffectAtom
		}>([
			{ name: 'child', owned: logSelection },
			{
				name: 'grandchild',
				owned: (events, sel) =>
					effectAtom(
						() => 0,
						(_next, _last, _read, _write, mountEffect) => {
							mountEffect(logSelection(events, sel))
						},
					),
			},
		])(
			'resumes a skipped $name effect when its owner is retained again in the flush',
			async ({ owned }) => {
				const events: string[] = []
				const sel = primitiveAtom(false)
				const owner = owning(events, owned(events, sel), 'owner')
				const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
				const store = createStore()
				store.subscribe(root, () => {})
				await flushMicrotask()
				store.mountEffect(selectedReader(sel, owner))
				await flushMicrotask()
				events.length = 0
				store.send(sel, true)
				await flushMicrotask()

				expect(events).toEqual(['cleanup false', 'setup true'])
			},
		)

		it('checks each shared owner once when skipping the orphaned children of a deep owner lattice', async () => {
			const depth = 26
			const sel = primitiveAtom(false)
			let runs = 0
			let level: EffectAtom[] = []
			for (let index = 0; index < depth; index++) {
				const owned = level
				function ownerEffect() {
					return effectAtom(
						(read) => read(sel),
						(_next, _last, _read, _write, mountEffect) => {
							runs++
							for (const child of owned) mountEffect(child)
						},
					)
				}
				level = [ownerEffect(), ownerEffect()]
			}
			const top = level
			const owner = primitiveAtom(0, {
				onMount: (_read, _write, mountEffect) => {
					for (const child of top) mountEffect(child)
				},
			})
			const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
			const store = createStore()
			store.subscribe(root, () => {})
			await flushMicrotask()
			runs = 0
			store.send(sel, true)
			await flushMicrotask()

			expect(runs).toBe(0)
		})

		it('runs a child effect that has not run yet when its owner is retained again in the flush', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const owner = mountWriteOwner(events, sel)
			const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
			const store = createStore()
			store.mountEffect(selectedReader(sel, owner))
			store.subscribe(root, () => {})
			await flushMicrotask()

			expect(events).toEqual(['setup true'])
		})

		it('keeps deferred teardowns pending when a subscriber releases a reference that is not the last', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const doublySubscribed = primitiveAtom(0)
			const resource = primitiveAtom(0, logMountCycle(events))
			const root = derivedAtom((read) => (read(sel) ? 0 : read(resource)))
			const store = createStore()
			store.subscribe(root, () => {})
			const unsubscribeDoublySubscribed = store.subscribe(
				doublySubscribed,
				() => {},
			)
			store.subscribe(doublySubscribed, () => {})
			store.subscribe(sel, () => {
				events.push('callback start')
				unsubscribeDoublySubscribed()
				events.push('callback end')
			})
			await flushMicrotask()
			events.length = 0
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual(['callback start', 'callback end', 'unmount'])
		})

		it.each<{ released: 'resource' | 'other' }>([
			{ released: 'resource' },
			{ released: 'other' },
		])(
			'keeps a resource for a queued effect when a subscriber releases the last reference to $released',
			async ({ released }) => {
				const events: string[] = []
				const sel = primitiveAtom(false)
				const resource = primitiveAtom(0, logMountCycle(events))
				const other = primitiveAtom(0)
				const root = derivedAtom((read) => (read(sel) ? 0 : read(resource)))
				const store = createStore()
				store.subscribe(root, () => {})
				store.mountEffect(selectedReader(sel, resource))
				const unsubscribeReleased = store.subscribe(
					{ resource, other }[released],
					() => {},
				)
				store.subscribe(sel, () => unsubscribeReleased())
				await flushMicrotask()
				events.length = 0
				store.send(sel, true)
				await flushMicrotask()

				expect(events).toEqual([])
			},
		)

		it('keeps a root a subscriber unsubscribes for a queued mount that retains it again', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const trigger = primitiveAtom(0)
			const resource = primitiveAtom(0, logMountCycle(events))
			const consumer = derivedAtom((read) => (read(sel) ? read(resource) : 0))
			const store = createStore()
			store.subscribe(consumer, () => {})
			const unsubscribeResource = store.subscribe(resource, () => {})
			store.subscribe(trigger, () => unsubscribeResource())
			await flushMicrotask()
			events.length = 0
			store.subscribe(mountWriter(sel, true), () => {})
			store.send(trigger, 1)
			await flushMicrotask()

			expect(events).toEqual([])
		})

		it('tears down a consumer before a dependency that an owned child still reads', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const dependency = primitiveAtom(0, logUnmount(events, 'dependency'))
			const consumer = derivedAtom<number>(
				(read) => read(dependency),
				undefined,
				logUnmount(events, 'consumer'),
			)
			const owner = owning(
				events,
				effectAtom(
					(read) => read(dependency),
					() => {},
				),
				'owner',
			)
			const root = derivedAtom((read) =>
				read(sel) ? 0 : read(consumer) + read(owner),
			)
			const store = createStore()
			store.subscribe(root, () => {})
			await flushMicrotask()
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toHaveLength(3)
			expect(events.indexOf('consumer')).toBeLessThan(
				events.indexOf('dependency'),
			)
		})

		it('tears down a dependency after a consumer that the teardown of an owner releases', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const dependency = primitiveAtom(1, logUnmount(events, 'dependency'))
			const consumer = derivedAtom<number>(
				(read) => (read(sel) ? 0 : read(dependency)),
				undefined,
				logUnmount(events, 'consumer'),
			)
			const owner = owning(
				events,
				effectAtom(
					(read) => read(consumer),
					() => {},
				),
				'owner',
			)
			const root = derivedAtom((read) => (read(sel) ? 0 : read(owner)))
			const store = createStore()
			store.subscribe(root, () => {})
			await flushMicrotask()
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toHaveLength(3)
			expect(events.indexOf('consumer')).toBeLessThan(
				events.indexOf('dependency'),
			)
		})

		function subscribedRoot() {
			const events: string[] = []
			const trigger = primitiveAtom(0)
			const dependency = primitiveAtom(0, logUnmount(events, 'dependency'))
			const root = derivedAtom<number>(
				(read) => read(dependency),
				undefined,
				logUnmount(events, 'root'),
			)
			const store = createStore()
			const unsubscribeRoot = store.subscribe(root, () => {})
			return { events, trigger, dependency, store, unsubscribeRoot }
		}

		it('tears down a root a subscriber unsubscribes at once and its dependency after the callback', async () => {
			const { events, trigger, store, unsubscribeRoot } = subscribedRoot()
			store.subscribe(trigger, () => {
				events.push('callback start')
				unsubscribeRoot()
				events.push('callback end')
			})
			await flushMicrotask()
			store.send(trigger, 1)
			await flushMicrotask()

			expect(events).toEqual([
				'callback start',
				'root',
				'callback end',
				'dependency',
			])
		})

		it('keeps the dependency of an unsubscribed root that the callback subscribes to', async () => {
			const { events, trigger, dependency, store, unsubscribeRoot } =
				subscribedRoot()
			store.subscribe(trigger, () => {
				events.push('callback start')
				unsubscribeRoot()
				store.subscribe(dependency, () => {})
				events.push('callback end')
			})
			await flushMicrotask()
			store.send(trigger, 1)
			await flushMicrotask()

			expect(events).toEqual(['callback start', 'root', 'callback end'])
		})

		it('tears down a deferred consumer before a dependency a subscriber unsubscribes', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const dependency = primitiveAtom(0, logUnmount(events, 'dependency'))
			const consumer = derivedAtom<number>(
				(read) => read(dependency),
				undefined,
				logUnmount(events, 'consumer'),
			)
			const root = derivedAtom((read) => (read(sel) ? 0 : read(consumer)))
			const store = createStore()
			store.subscribe(root, () => {})
			const unsubscribeDependency = store.subscribe(dependency, () => {})
			store.subscribe(sel, () => unsubscribeDependency())
			await flushMicrotask()
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual(['consumer', 'dependency'])
		})
	})
})
