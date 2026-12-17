import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'

import {
	atomFamily,
	createStore,
	derivedAtom,
	effectAtom,
	primitiveAtom,
	TRANSIENT,
	type AtomSymbol,
	type ResolvedAtom,
} from '.'
import { snapshotOf } from '../snapshot'
import { defined, flushMicrotask, type Value } from './utils.testing'

type Subscribable = Pick<ResolvedAtom<number, never>, 'subscribe'>

type ModeContext = {
	direct: Subscribable
	familyDirect: Subscribable
	handle: () => Subscribable
	atomHandle: () => Subscribable
}

type ModeConfig = {
	TTL?: number
	target: (context: ModeContext) => Subscribable
	other?: (context: ModeContext) => Subscribable['subscribe']
}

const modeConfigs = {
	store: { target: ({ direct }) => direct },
	'resolved atom': {
		target: ({ atomHandle }) => atomHandle(),
	},
	'family store': {
		target: ({ familyDirect }) => familyDirect,
	},
	'resolved family': { target: ({ handle }) => handle() },
	'mixed family': {
		target: ({ handle }) => handle(),
		other: ({ familyDirect }) => familyDirect.subscribe,
	},
	'transient handle': {
		TTL: TRANSIENT,
		target: ({ handle }) => handle(),
	},
} satisfies Record<string, ModeConfig>

type Mode = keyof typeof modeConfigs
const modes = Object.keys(modeConfigs) as Mode[]

function setup(mode: Mode, atom: AtomSymbol<number, never>) {
	const config: ModeConfig = modeConfigs[mode]
	const store = createStore()
	const family = atomFamily(() => ({ ...atom }), { TTL: config.TTL ?? 0 })
	const context: ModeContext = {
		direct: { subscribe: (notify) => store.subscribe(atom, notify) },
		familyDirect: {
			subscribe: (notify) => store.subscribe(family, 'key', notify),
		},
		handle: () => store.resolve(family, 'key'),
		atomHandle: () => store.resolve(atom),
	}
	const target = config.target(context)
	return {
		store,
		target,
		subscribeOther: config.other?.(context) ?? target.subscribe,
	}
}

type Action =
	| { type: 'unsubscribe'; handle: number }
	| { type: 'subscribe'; callback: number; other: boolean }

const action: fc.Arbitrary<Action> = fc.oneof(
	fc.record({
		type: fc.constant('unsubscribe' as const),
		handle: fc.nat({ max: 30 }),
	}),
	fc.record({
		type: fc.constant('subscribe' as const),
		callback: fc.nat({ max: 2 }),
		other: fc.boolean(),
	}),
)

const operation = fc.oneof(
	{ weight: 4, arbitrary: action },
	{ weight: 3, arbitrary: fc.record({ type: fc.constant('write' as const) }) },
	{ weight: 4, arbitrary: fc.record({ type: fc.constant('yield' as const) }) },
)

const scripts = fc.array(fc.array(action, { maxLength: 3 }), {
	minLength: 3,
	maxLength: 3,
})

type Registration = { references: number }

/**
 * Models subscriptions as a registration per distinct callback. A flush
 * notifies when the value differs from the baseline, the value last delivered
 * or held when the first registration was added, and delivers to a snapshot of
 * registrations, skipping those removed or replaced before their turn.
 */
async function run(
	mode: Mode,
	scripts: Action[][],
	operations: Value<typeof operation>[],
) {
	const source = primitiveAtom(0)
	const events: string[] = []
	const live = new Set<string>()
	const violations: string[] = []
	function resource(name: string, requires: string[], forbids: string[]) {
		return {
			start: () => {
				events.push(`${name} start`)
				if (live.has(name)) violations.push(`${name} started twice`)
				for (const other of requires)
					if (!live.has(other))
						violations.push(`${name} started before ${other}`)
				live.add(name)
			},
			stop: () => {
				events.push(`${name} stop`)
				if (!live.delete(name)) violations.push(`${name} stopped twice`)
				for (const other of forbids)
					if (live.has(other))
						violations.push(`${name} stopped before ${other}`)
			},
		}
	}
	const sourceMount = resource('source mount', [], ['consumer mount', 'effect'])
	const consumerMount = resource('consumer mount', ['source mount'], ['effect'])
	const effect = resource('effect', ['consumer mount'], [])
	const atom = derivedAtom((read) => read(source), undefined, {
		onMount: (_read, _write, mountEffect) => {
			consumerMount.start()
			mountEffect(
				effectAtom(() => {
					effect.start()
					return effect.stop
				}),
			)
			return consumerMount.stop
		},
	})
	source.onMount = () => {
		sourceMount.start()
		return sourceMount.stop
	}
	const { store, target, subscribeOther } = setup(mode, atom)

	const calls: number[] = []
	const expected: number[] = []
	const disposers: (() => void)[] = []
	const history: string[] = []
	function report(label: string) {
		return `${label}\nsteps:\n${history.join('\n')}\nevents:\n${events.join('\n')}`
	}
	const model: {
		registration: Registration
		callback: number
		active: boolean
	}[] = []
	const registrations = new Map<number, Registration>()
	let counter = 0
	let baseline = counter

	const callbacks: (() => void)[] = scripts.map((script, id) => () => {
		calls.push(id)
		for (const step of script) applyReal(step)
	})
	function applyReal(step: Action) {
		if (step.type === 'subscribe') {
			disposers.push(
				(step.other ? subscribeOther : target.subscribe)(
					defined(callbacks[step.callback]),
				),
			)
			return
		}
		if (disposers.length > 0)
			defined(disposers[step.handle % disposers.length])()
	}
	function applyModel(step: Action) {
		if (step.type === 'subscribe') {
			let registration = registrations.get(step.callback)
			if (!registration) {
				if (registrations.size === 0) baseline = counter
				registration = { references: 0 }
				registrations.set(step.callback, registration)
			}
			registration.references++
			model.push({ registration, callback: step.callback, active: true })
			return
		}
		if (model.length === 0) return
		const handle = defined(model[step.handle % model.length])
		if (!handle.active) return
		handle.active = false
		if (--handle.registration.references === 0)
			registrations.delete(handle.callback)
	}
	function deliverModel() {
		if (registrations.size === 0 || counter === baseline) return
		baseline = counter
		const snapshot = [...registrations]
		for (const [callback, registration] of snapshot)
			if (registrations.get(callback) === registration) {
				expected.push(callback)
				for (const inner of defined(scripts[callback])) applyModel(inner)
			}
	}

	for (const [index, step] of operations.entries()) {
		const label = `step ${index} ${JSON.stringify(step)}`
		history.push(label)
		switch (step.type) {
			case 'write':
				store.send(source, ++counter)
				break
			case 'yield': {
				deliverModel()
				await flushMicrotask()
				expect(calls, report(`${label}: delivered callbacks`)).toEqual(expected)
				expect(violations, report(label)).toEqual([])
				const active = model.some(({ active }) => active)
				expect(live.has('source mount'), report(`${label}: source`)).toBe(
					active,
				)
				expect(live.has('consumer mount'), report(`${label}: consumer`)).toBe(
					active,
				)
				expect(live.has('effect'), report(`${label}: effect`)).toBe(active)
				break
			}
			default:
				applyReal(step)
				applyModel(step)
		}
	}
	function disposeAll() {
		for (const dispose of disposers) dispose()
	}
	disposeAll()
	disposeAll()
	expect(violations, report('after releasing twice')).toEqual([])
	expect([...live], report('resources outliving all disposals')).toEqual([])
}

describe.each(modes)('%s subscription references', (mode) => {
	it('delivers each distinct callback once per update to a snapshot of registrations', async () => {
		await fc.assert(
			fc.asyncProperty(
				scripts,
				fc.array(operation, { maxLength: 30 }),
				(scripts, operations) => run(mode, scripts, operations),
			),
			{
				numRuns: 200,
				examples: [
					[
						[
							[
								{ type: 'unsubscribe', handle: 15 },
								{ type: 'subscribe', callback: 1, other: false },
							],
							[],
							[],
						],
						[
							{ type: 'subscribe', callback: 0, other: false },
							{ type: 'write' },
							{ type: 'subscribe', callback: 1, other: false },
							{ type: 'yield' },
						],
					],
				],
			},
		)
	}, 15_000)
})

describe('value-change delivery', () => {
	const other = { value: 'other' }
	const shared = { value: 'shared' }

	it.each<{
		title: string
		initial: unknown
		final: unknown
		notifications: number
	}>([
		{ title: 'returns to it', initial: 0, final: 0, notifications: 0 },
		{ title: 'returns to NaN', initial: NaN, final: NaN, notifications: 0 },
		{ title: 'ends on -0 from 0', initial: 0, final: -0, notifications: 1 },
		{
			title: 'ends on a deep-equal copy',
			initial: shared,
			final: { ...shared },
			notifications: 1,
		},
	])(
		'compares a primitive with its baseline under Object.is when it changes and $title before the flush',
		async ({ initial, final, notifications }) => {
			const atom = primitiveAtom<unknown>(initial)
			const store = createStore()
			const notify = vi.fn()
			store.subscribe(atom, notify)
			await flushMicrotask()
			store.send(atom, other)
			store.send(atom, final)
			await flushMicrotask()
			expect(notify).toHaveBeenCalledTimes(notifications)
		},
	)

	it('notifies nobody when a derived value returns to its baseline after an intermediate read', async () => {
		const source = primitiveAtom(0)
		const parity = derivedAtom((read) => read(source) % 2)
		const store = createStore()
		const notify = vi.fn()
		store.subscribe(parity, notify)
		await flushMicrotask()
		store.send(source, 1)
		expect(store.peek(parity)).toBe(1)
		store.send(source, 2)
		expect(store.peek(parity)).toBe(0)
		await flushMicrotask()
		expect(notify).not.toHaveBeenCalled()
	})

	it.each([
		{ title: 'primitive', target: (source: AtomSymbol<number, any>) => source },
		{
			title: 'derived',
			target: (source: AtomSymbol<number, any>) =>
				derivedAtom((read) => read(source) * 2),
		},
	])(
		'notifies a $title change that was read before the flush',
		async ({ target }) => {
			const source = primitiveAtom(0)
			const atom = target(source)
			const store = createStore()
			const notify = vi.fn()
			store.subscribe(atom, notify)
			await flushMicrotask()
			store.send(source, 1)
			store.peek(atom)
			store.resolve(atom).peek()
			await flushMicrotask()
			expect(notify).toHaveBeenCalledOnce()
		},
	)

	it('notifies the subscribers of a write made by onMount in the flush that runs it', async () => {
		const target = primitiveAtom(0)
		const writer = primitiveAtom(0, {
			onMount: (_read, write) => write(target, 1),
		})
		const store = createStore()
		const notify = vi.fn()
		store.subscribe(target, notify)
		await flushMicrotask()
		store.subscribe(writer, () => {})
		await flushMicrotask()
		expect(notify).toHaveBeenCalledOnce()
	})

	it('sets the baseline when the first registration is added, without notifying', async () => {
		const count = primitiveAtom(0)
		const store = createStore()
		const notify = vi.fn()
		store.send(count, 1)
		const unsubscribe = store.subscribe(count, notify)
		await flushMicrotask()
		expect(notify).not.toHaveBeenCalled()
		unsubscribe()
		store.send(count, 2)
		await flushMicrotask()
		store.subscribe(count, notify)
		store.send(count, 3)
		store.send(count, 2)
		await flushMicrotask()
		expect(notify).not.toHaveBeenCalled()
		store.send(count, 3)
		await flushMicrotask()
		expect(notify).toHaveBeenCalledOnce()
	})

	it('keeps the baseline when another registration is added', async () => {
		const count = primitiveAtom(0)
		const store = createStore()
		const calls: string[] = []
		store.subscribe(count, () => calls.push('first'))
		await flushMicrotask()
		store.send(count, 1)
		store.subscribe(count, () => calls.push('second'))
		await flushMicrotask()
		expect(calls).toEqual(['first', 'second'])
	})

	it.each([
		{
			title: 'later in the flush once, including the write',
			order: ['source', 'target'] as const,
			first: ['source:1', 'target:11'],
			next: ['source:1', 'target:11'],
		},
		{
			title: 'earlier in the flush again in the next flush',
			order: ['target', 'source'] as const,
			first: ['target:1', 'source:1'],
			next: ['target:1', 'source:1', 'target:11'],
		},
	])(
		'notifies a subscription of an atom a subscriber writes $title',
		async ({ order, first, next }) => {
			const atoms = { source: primitiveAtom(0), target: primitiveAtom(0) }
			const store = createStore()
			const calls: string[] = []
			store.subscribe(atoms.source, () => {
				calls.push(`source:${store.peek(atoms.source)}`)
				store.send(atoms.target, (value) => value + 10)
			})
			store.subscribe(atoms.target, () =>
				calls.push(`target:${store.peek(atoms.target)}`),
			)
			await flushMicrotask()
			for (const name of order) store.send(atoms[name], 1)
			await flushMicrotask()
			expect(calls).toEqual(first)
			await flushMicrotask()
			expect(calls).toEqual(next)
		},
	)
	it('notifies a subscribed dependency evaluated by an earlier subscriber', async () => {
		const source = primitiveAtom(0)
		const relay = derivedAtom((read) => read(source))
		const dependency = derivedAtom((read) => read(source) * 10)
		const consumer = derivedAtom((read) => read(relay) + read(dependency))
		const store = createStore()
		const calls: string[] = []
		store.subscribe(consumer, () => calls.push('consumer'))
		store.subscribe(dependency, () => calls.push('dependency'))
		store.send(source, 1)
		await flushMicrotask()
		expect(calls).toEqual(['consumer', 'dependency'])
	})

	it.each([
		{
			title: 'the same callback',
			replacement: (callback: () => void) => callback,
		},
		{
			title: 'a new callback',
			replacement: (callback: () => void) => () => callback(),
		},
	])(
		'delays a registration made by the cleanup of a resource released by evaluation, re-registering $title',
		async ({ replacement }) => {
			const source = primitiveAtom(0)
			const resource = primitiveAtom(0)
			const switcher = derivedAtom((read) =>
				read(source) === 0 ? read(resource) : read(source),
			)
			const watched = derivedAtom((read) => read(source))
			const store = createStore()
			const calls: string[] = []
			function callback() {
				return calls.push('watched')
			}
			let unsubscribeWatched = store.subscribe(watched, callback)
			resource.onMount = () => () => {
				unsubscribeWatched()
				unsubscribeWatched = store.subscribe(watched, replacement(callback))
			}
			store.subscribe(switcher, () => calls.push('switcher'))
			await flushMicrotask()
			store.send(source, 1)
			await flushMicrotask()
			expect(calls).toEqual(['watched', 'switcher'])
			store.send(source, 2)
			await flushMicrotask()
			expect(calls).toEqual(['watched', 'switcher', 'switcher', 'watched'])
		},
	)
})

describe('render snapshot', () => {
	it('reads the baseline of an atom while it has callbacks and its current value otherwise', async () => {
		const store = createStore()
		const handle = store.resolve(primitiveAtom(0))
		const snapshot = snapshotOf(handle)
		handle.send(1)
		expect(snapshot()).toBe(1)
		const unsubscribe = handle.subscribe(() => {})
		handle.send(2)
		expect([snapshot(), handle.peek()]).toEqual([1, 2])
		await flushMicrotask()
		expect(snapshot()).toBe(2)
		unsubscribe()
		handle.send(3)
		expect(snapshot()).toBe(3)
	})
})
