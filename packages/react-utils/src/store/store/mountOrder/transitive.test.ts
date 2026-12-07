import { describe, expect, it } from 'vitest'

import { derivedAtom, primitiveAtom, type AtomSymbol, type Read } from '..'
import { noop } from '../../../functions'
import { createStore, flushMicrotask } from '../utils.testing'

describe('mount order within a flush', () => {
	describe('transitive', () => {
		function logMount(order: string[], name: string) {
			return {
				onMount: () => {
					order.push(name)
				},
			}
		}
		function fixture(order: string[]) {
			const flag = primitiveAtom(false)
			const sw = primitiveAtom(false)
			const e = primitiveAtom(1, logMount(order, 'E'))
			const b = primitiveAtom(0, {
				onMount: (_read, write) => {
					order.push('B')
					write(flag, true)
				},
			})
			const m = derivedAtom((read) => (read(flag) ? read(e) : 0))
			const m2 = derivedAtom((read) => (read(sw) ? read(b) : 0))
			return { flag, sw, e, b, m, m2 }
		}
		type Atoms = ReturnType<typeof fixture>
		it.each<{
			name: string
			read: (read: Read, atoms: Atoms) => number
		}>([
			{
				name: 'a mounted intermediate gains the dependency',
				read: (read, { sw, b, m }) => (read(sw) ? read(b) : 0) + read(m),
			},
			{
				name: 'the consumer itself gains the dependency',
				read: (read, { sw, b, flag, e }) =>
					(read(sw) ? read(b) : 0) + (read(flag) ? read(e) : 0),
			},
			{
				name: 'the writer is reached through a mounted intermediate without onMount',
				read: (read, { m2, flag, e }) => (read(flag) ? read(e) : 0) + read(m2),
			},
			{
				name: 'a mounted intermediate is walked before the writer',
				read: (read, { sw, b, m }) => read(m) + (read(sw) ? read(b) : 0),
			},
		])(
			'mounts the new dependency first when $name',
			async ({ read: selectRead }) => {
				const order: string[] = []
				const atoms = fixture(order)
				const a = derivedAtom(
					(read) => selectRead(read, atoms),
					undefined,
					logMount(order, 'A'),
				)
				const store = createStore()
				store.subscribe(atoms.m, () => {})
				store.subscribe(atoms.m2, () => {})
				await flushMicrotask()
				store.subscribe(a, () => {})
				store.send(atoms.sw, true)
				await flushMicrotask()

				expect(order).toEqual(['B', 'E', 'A'])
			},
		)

		it('invalidates a completed walk when a later root relinks a mounted intermediate', async () => {
			const order: string[] = []
			const flag = primitiveAtom(false)
			const dependency = primitiveAtom(1, logMount(order, 'dependency'))
			const middle = derivedAtom((read) => (read(flag) ? read(dependency) : 0))
			const first = derivedAtom(
				(read) => read(middle),
				undefined,
				logMount(order, 'first'),
			)
			const writer = primitiveAtom(0, {
				onMount: (_read, write) => {
					order.push('writer')
					write(flag, true)
				},
			})
			const last = derivedAtom(
				(read) => read(middle) + read(writer),
				undefined,
				logMount(order, 'last'),
			)
			const store = createStore()
			store.subscribe(middle, () => {})
			await flushMicrotask()
			store.subscribe(first, () => {})
			store.subscribe(last, () => {})

			await flushMicrotask()

			expect(order).toEqual(['first', 'writer', 'dependency', 'last'])
		})

		it('mounts reversed dependencies before their new consumer after an onMount write', async () => {
			const order: string[] = []
			const store = createStore()
			const enabled = primitiveAtom(false)
			const reversed = primitiveAtom(false)
			const writer = primitiveAtom(1, {
				onMount: (_read, write) => {
					order.push('writer')
					store.subscribe(middle, () => {})
					write(reversed, true)
				},
			})
			const middle: AtomSymbol<number, never> = derivedAtom(
				(read) => (read(reversed) ? read(root) : read(writer)),
				undefined,
				logMount(order, 'middle'),
			)
			const root: AtomSymbol<number, never> = derivedAtom(
				(read) => (!read(enabled) ? 0 : read(reversed) ? 100 : read(middle)),
				undefined,
				logMount(order, 'root'),
			)
			store.subscribe(root, () => {})
			store.send(enabled, true)

			await flushMicrotask()

			expect(order).toEqual(['writer', 'root', 'middle'])
		})

		it('does not mount a sibling that an onMount write unlinked', async () => {
			const order: string[] = []
			const flag = primitiveAtom(false)
			const keep = primitiveAtom(true)
			const sw = primitiveAtom(false)
			const a = primitiveAtom(1, {
				onMount: (_read, write) => {
					order.push('A')
					write(keep, false)
				},
			})
			const b = primitiveAtom(2, {
				onMount: () => {
					order.push('B')
					return () => {
						order.push('~B')
					}
				},
			})
			const i = derivedAtom(
				(read) => (read(flag) ? read(a) + (read(keep) ? read(b) : 0) : 0),
				undefined,
				logMount(order, 'I'),
			)
			const c = derivedAtom(
				(read) => (read(sw) ? read(i) : 0),
				undefined,
				logMount(order, 'C'),
			)
			const store = createStore()
			store.subscribe(c, () => {})
			store.send(flag, true)
			store.send(sw, true)
			await flushMicrotask()
			await flushMicrotask()

			expect(order).toEqual(['A', 'I', 'C'])
		})

		it('does not mount a sibling unlinked by a write below an intermediate', async () => {
			const order: string[] = []
			const enabled = primitiveAtom(false)
			const keep = primitiveAtom(true)
			const writer = primitiveAtom(1, {
				onMount: (_read, write) => {
					order.push('writer')
					write(keep, false)
				},
			})
			const middle = derivedAtom(
				(read) => read(writer),
				undefined,
				logMount(order, 'middle'),
			)
			const sibling = primitiveAtom(2, logMount(order, 'sibling'))
			const parent = derivedAtom(
				(read) =>
					read(enabled) ? read(middle) + (read(keep) ? read(sibling) : 0) : 0,
				undefined,
				logMount(order, 'parent'),
			)
			const store = createStore()
			store.subscribe(parent, () => {})
			store.send(enabled, true)

			await flushMicrotask()

			expect(order).toEqual(['writer', 'middle', 'parent'])
		})

		it('mounts a dependency gained through an unmounted intermediate before the consumer', async () => {
			const order: string[] = []
			const flag = primitiveAtom(false)
			const sw = primitiveAtom(false)
			const g = primitiveAtom(1, {
				onMount: (_read, write) => {
					order.push('G')
					write(flag, true)
				},
			})
			const i = derivedAtom((read) => read(g), undefined, logMount(order, 'I'))
			const e = primitiveAtom(1, logMount(order, 'E'))
			const c = derivedAtom(
				(read) => (read(sw) ? read(i) : 0) + (read(flag) ? read(e) : 0),
				undefined,
				logMount(order, 'C'),
			)
			const store = createStore()
			store.subscribe(c, () => {})
			store.send(sw, true)
			await flushMicrotask()
			await flushMicrotask()

			expect(order).toEqual(['G', 'I', 'E', 'C'])
		})

		it('keeps a node mounted when user code releases and retains it again during its own walk', async () => {
			const order: string[] = []
			const sw = primitiveAtom(false)
			let unsubscribeN = noop
			let unsubscribeP = noop
			let tornDown = false
			const store = createStore()
			const d = primitiveAtom(1, {
				onMount: () => {
					order.push('D')
					if (tornDown) return
					tornDown = true
					unsubscribeN()
					unsubscribeP()
					unsubscribeP = store.subscribe(p, () => {})
					return () => {
						order.push('~D')
					}
				},
			})
			const n = derivedAtom((read) => (read(sw) ? read(d) : 0), undefined, {
				onMount: () => {
					order.push('N')
					return () => {
						order.push('~N')
					}
				},
			})
			const p = derivedAtom((read) => read(n), undefined, logMount(order, 'P'))
			unsubscribeN = store.subscribe(n, () => {})
			await flushMicrotask()
			unsubscribeP = store.subscribe(p, () => {})
			store.send(sw, true)
			await flushMicrotask()

			expect(order).toEqual(['N', 'D', 'P'])
		})

		it('mounts the parent after a sibling released and retained again without a write', async () => {
			const order: string[] = []
			let unsubscribeR = noop
			let tornDown = false
			const store = createStore()
			const w = primitiveAtom(1, {
				onMount: () => {
					order.push('W')
					return () => {
						order.push('~W')
					}
				},
			})
			const x = primitiveAtom(2, {
				onMount: () => {
					order.push('X')
					if (tornDown) return
					tornDown = true
					unsubscribeR()
					unsubscribeR = store.subscribe(r, () => {})
				},
			})
			const sw = primitiveAtom(false)
			const r = derivedAtom(
				(read) => (read(sw) ? read(w) + read(x) : 0),
				undefined,
				logMount(order, 'R'),
			)
			unsubscribeR = store.subscribe(r, () => {})
			store.send(sw, true)
			store.subscribe(x, () => {})
			await flushMicrotask()

			expect(order).toEqual(['W', 'X', 'R'])
		})

		it('mounts a dependency that a subscriber write gives a queued mount before it', async () => {
			const order: string[] = []
			const selectSecond = primitiveAtom(false)
			const first = primitiveAtom(1)
			const second = primitiveAtom(2, logMount(order, 'S'))
			const picked = derivedAtom(
				(read) => (read(selectSecond) ? read(second) : read(first)),
				undefined,
				logMount(order, 'P'),
			)
			const trigger = primitiveAtom(0)
			const store = createStore()
			store.subscribe(trigger, () => store.subscribe(picked, () => {}))
			store.subscribe(trigger, () => store.send(selectSecond, true))
			await flushMicrotask()
			store.send(trigger, 1)
			await flushMicrotask()

			expect(order).toEqual(['S', 'P'])
		})
	})
})
