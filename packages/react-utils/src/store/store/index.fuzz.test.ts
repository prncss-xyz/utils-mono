import fc from 'fast-check'
import { expect, it } from 'vitest'

import { createStore, derivedAtom, primitiveAtom, type AtomSymbol } from '.'
import { defined, flushMicrotask, takeSlot } from './utils.testing'

const value = fc.integer({ min: 0, max: 4 })
const dependency = fc.integer({ min: 0, max: 9 })
const graph = fc
	.record({
		primitives: fc.array(value, { minLength: 1, maxLength: 3, size: 'max' }),
		derived: fc.array(
			fc.record({
				a: dependency,
				b: dependency,
				c: dependency,
				modulus: fc.integer({ min: 2, max: 4 }),
			}),
			{ minLength: 1, maxLength: 8, size: 'max' },
		),
	})
	.map(({ primitives, derived }) => ({
		primitives,
		derived: derived.map(({ a, b, c, modulus }, index) => ({
			a: a % (primitives.length + index),
			b: b % (primitives.length + index),
			c: c % (primitives.length + index),
			modulus,
		})),
	}))

const scenario = graph.chain((graph) => {
	const primitive = fc.integer({ min: 0, max: graph.primitives.length - 1 })
	const derived = fc.integer({ min: 0, max: graph.derived.length - 1 })
	const read = fc.record({ type: fc.constant('read'), derived })
	const operation = fc.oneof(
		{
			weight: 6,
			arbitrary: fc.record({ type: fc.constant('write'), primitive, value }),
		},
		{
			weight: 3,
			arbitrary: fc.record({ type: fc.constant('subscribe'), derived }),
		},
		{
			weight: 2,
			arbitrary: fc.record({
				type: fc.constant('unsubscribe'),
				slot: fc.integer({ min: 0, max: 59 }),
			}),
		},
		{ weight: 4, arbitrary: fc.record({ type: fc.constant('yield') }) },
		{ weight: 5, arbitrary: read },
	)
	return fc
		.tuple(fc.array(operation, { maxLength: 59, size: 'max' }), read)
		.map(([operations, finalRead]) => ({
			graph,
			operations: [...operations, finalRead],
		}))
})

it('matches a reference evaluation across random derived graphs', async () => {
	await fc.assert(
		fc.asyncProperty(scenario, async ({ graph, operations }) => {
			const store = createStore()
			const primitives = graph.primitives.map((initial) =>
				primitiveAtom(initial),
			)
			const nodes = [...primitives] as AtomSymbol<number, never>[]
			function nodeAt(index: number) {
				return defined(nodes[index])
			}
			for (const { a, b, c, modulus } of graph.derived) {
				nodes.push(
					derivedAtom((read) =>
						read(nodeAt(a)) % modulus === 0
							? read(nodeAt(b))
							: read(nodeAt(c)) % modulus,
					),
				)
			}
			const expected = [...graph.primitives]
			function reference(index: number): number {
				if (index < primitives.length) return defined(expected[index])
				const { a, b, c, modulus } = defined(
					graph.derived[index - primitives.length],
				)
				return reference(a) % modulus === 0
					? reference(b)
					: reference(c) % modulus
			}
			const unsubscribes: (() => void)[] = []
			const steps: string[] = []
			function report(label: string) {
				return `${label}\nsteps:\n${steps.join('\n')}`
			}
			function checkRead(step: string, derived: number) {
				for (const [index, primitive] of primitives.entries())
					expect(
						store.peek(primitive),
						report(`${step}: primitive ${index}`),
					).toBe(expected[index])
				const index = primitives.length + derived
				expect(
					store.peek(nodeAt(index)),
					report(`${step}: node ${index}`),
				).toBe(reference(index))
			}
			try {
				for (const [position, operation] of operations.entries()) {
					const step = `step ${position} ${JSON.stringify(operation)}`
					steps.push(step)
					switch (operation.type) {
						case 'write':
							store.send(
								defined(primitives[operation.primitive]),
								operation.value,
							)
							expected[operation.primitive] = operation.value
							break
						case 'subscribe':
							unsubscribes.push(
								store.subscribe(
									nodeAt(primitives.length + operation.derived),
									() => {},
								),
							)
							break
						case 'unsubscribe':
							takeSlot(unsubscribes, operation.slot)?.()
							break
						case 'yield':
							await flushMicrotask()
							break
						case 'read':
							checkRead(step, operation.derived)
							break
					}
				}
			} finally {
				for (const unsubscribe of unsubscribes) unsubscribe()
				await flushMicrotask()
			}
		}),
		{ numRuns: 2000 },
	)
}, 15_000)
