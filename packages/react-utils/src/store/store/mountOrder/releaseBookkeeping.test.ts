import { describe, expect, it } from 'vitest'

import {
	derivedAtom,
	effectAtom,
	primitiveAtom,
	type AtomSymbol,
	type EffectAtom,
} from '..'
import { createStore, flushMicrotask } from '../utils.testing'
import { logUnmount, logMountCycle, mountWriter } from './helpers.testing'

describe('mount order within a flush', () => {
	describe('release bookkeeping', () => {
		function diamond<Args extends unknown[]>(leaf: AtomSymbol<number, Args>) {
			const sel = primitiveAtom(false)
			const mode = primitiveAtom(false)
			const gated = derivedAtom<number>((read) => (read(sel) ? 0 : read(leaf)))
			const direct = derivedAtom<number>((read) => read(gated))
			const bypass = derivedAtom<number>((read) => read(leaf))
			const joined = derivedAtom<number>((read) => read(gated) + read(bypass))
			const top = derivedAtom<number>((read) =>
				read(mode) ? read(joined) : read(direct),
			)
			return { sel, mode, top }
		}
		it('keeps a dependency mounted when a stale consumer is dropped and another path regains it in the same flush', async () => {
			const events: string[] = []
			const resource = primitiveAtom(0, logMountCycle(events))
			const { sel, mode, top } = diamond(resource)
			const store = createStore()
			store.subscribe(top, () => {})
			await flushMicrotask()
			store.send(sel, true)
			store.send(mode, true)
			await flushMicrotask()

			expect(events).toEqual(['mount'])
		})

		it('keeps a dependency mounted when a mount write regains it after its only stale consumer is dropped', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const trigger = primitiveAtom(false)
			const resource = primitiveAtom(0, logMountCycle(events))
			const writer = mountWriter(trigger, true)
			const gated = derivedAtom<number>((read) =>
				read(sel) ? 0 : read(resource),
			)
			const top = derivedAtom<number>((read) => read(gated))
			const regain = derivedAtom<number>((read) =>
				read(trigger) ? read(resource) : 0,
			)
			const store = createStore()
			store.subscribe(top, () => {})
			store.subscribe(regain, () => {})
			await flushMicrotask()
			store.send(sel, true)
			store.subscribe(writer, () => {})
			await flushMicrotask()

			expect(events).toEqual(['mount'])
		})

		it('never mounts a pending subgraph below a dependency dropped by a stale consumer', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const resource = primitiveAtom(0, logMountCycle(events))
			const left = derivedAtom<number>((read) => read(resource))
			const right = derivedAtom<number>((read) => read(resource))
			const leaf = derivedAtom<number>((read) => read(left) + read(right))
			const gated = derivedAtom<number>((read) => (read(sel) ? 0 : read(leaf)))
			const direct = derivedAtom<number>((read) => read(gated))
			const top = derivedAtom<number>((read) => read(direct))
			const store = createStore()
			store.subscribe(top, () => {})
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual([])
		})

		it('keeps a dependency mounted when its live resource sits below a dropped dependency that is not mounted yet', async () => {
			const events: string[] = []
			const resource = primitiveAtom(0, logMountCycle(events))
			const inner = derivedAtom<number>((read) => read(resource))
			const { sel, mode, top } = diamond(inner)
			const store = createStore()
			const unsubscribeResource = store.subscribe(resource, () => {})
			await flushMicrotask()
			store.subscribe(top, () => {})
			unsubscribeResource()
			store.send(sel, true)
			store.send(mode, true)
			await flushMicrotask()

			expect(events).toEqual(['mount'])
		})

		function gatedPair() {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const resource = primitiveAtom(0, logMountCycle(events))
			const gatedOn = derivedAtom<number>((read) =>
				read(sel) ? read(resource) : 0,
			)
			const gatedOff = derivedAtom<number>((read) =>
				read(sel) ? 0 : read(resource),
			)
			const through = derivedAtom<number>((read) => read(gatedOff))
			return { events, sel, resource, gatedOn, gatedOff, through }
		}
		it.each<{
			name: string
			effect: (atoms: ReturnType<typeof gatedPair>) => EffectAtom
		}>([
			{
				name: 'its selector reads two intermediates that swap the dependency',
				effect: ({ gatedOn, gatedOff }) =>
					effectAtom(
						(read) => read(gatedOn) + read(gatedOff),
						() => {},
					),
			},
			{
				name: 'its body reads two intermediates that swap the dependency',
				effect: ({ gatedOn, gatedOff }) =>
					effectAtom((read) => {
						read(gatedOff)
						read(gatedOn)
					}),
			},
			{
				name: 'it reads the dependency directly once an intermediate below a derived drops it',
				effect: ({ sel, resource, through }) =>
					effectAtom(
						(read) => (read(sel) ? read(resource) : read(through)),
						() => {},
					),
			},
		])(
			'keeps a dependency mounted for an effect consumer when $name',
			async ({ effect }) => {
				const atoms = gatedPair()
				const store = createStore()
				store.mountEffect(effect(atoms))
				await flushMicrotask()
				store.send(atoms.sel, true)
				await flushMicrotask()
				store.send(atoms.sel, false)
				await flushMicrotask()

				expect(atoms.events).toEqual(['mount'])
			},
		)

		function gatedEffect(
			{ sel, resource }: ReturnType<typeof gatedPair>,
			readWhen: boolean,
		) {
			return effectAtom(
				(read) => (read(sel) === readWhen ? read(resource) : 0),
				() => {},
			)
		}
		it.each<{
			name: string
			mountRoots: (
				store: ReturnType<typeof createStore>,
				atoms: ReturnType<typeof gatedPair>,
			) => void
		}>([
			{
				name: 'two subscriptions',
				mountRoots: (store, { gatedOff, gatedOn }) => {
					store.subscribe(gatedOff, () => {})
					store.subscribe(gatedOn, () => {})
				},
			},
			{
				name: 'two effects',
				mountRoots: (store, atoms) => {
					store.mountEffect(gatedEffect(atoms, false))
					store.mountEffect(gatedEffect(atoms, true))
				},
			},
			{
				name: 'a subscription and an effect',
				mountRoots: (store, atoms) => {
					store.subscribe(atoms.gatedOff, () => {})
					store.mountEffect(gatedEffect(atoms, true))
				},
			},
		])(
			'keeps a dependency mounted when it moves between $name',
			async ({ mountRoots }) => {
				const atoms = gatedPair()
				const store = createStore()
				mountRoots(store, atoms)
				await flushMicrotask()
				store.send(atoms.sel, true)
				await flushMicrotask()
				store.send(atoms.sel, false)
				await flushMicrotask()

				expect(atoms.events).toEqual(['mount'])
			},
		)

		it('tears down a dropped consumer before a dependency it read through a path that stays mounted', async () => {
			const events: string[] = []
			const sel = primitiveAtom(false)
			const resource = primitiveAtom(0, logUnmount(events, 'resource'))
			const gated = derivedAtom((read) => (read(sel) ? 0 : read(resource)))
			const shared = derivedAtom((read) => read(gated))
			const consumer = derivedAtom<number>(
				(read) => read(shared),
				undefined,
				logUnmount(events, 'consumer'),
			)
			const dropping = derivedAtom((read) => (read(sel) ? 0 : read(consumer)))
			const store = createStore()
			store.subscribe(dropping, () => {})
			store.subscribe(shared, () => {})
			await flushMicrotask()
			store.send(sel, true)
			await flushMicrotask()

			expect(events).toEqual(['consumer', 'resource'])
		})
	})
})
