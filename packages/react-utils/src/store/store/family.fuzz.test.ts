import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'

import {
	atomFamily,
	createStore,
	derivedAtom,
	primitiveAtom,
	type ResolvedAtom,
} from '.'
import type { SetStateWithReset } from '../../functions'
import { defined, takeSlot, type Value } from './utils.testing'

type Key = { id: number }
type Handle = ResolvedAtom<string, [SetStateWithReset<string>]>
type Target = { id: number; via: boolean; slot: number }

const id = fc.integer({ min: 0, max: 2 })
const target = {
	id,
	via: fc.boolean(),
	slot: fc.nat({ max: 20 }),
}
const operation = fc.oneof(
	{
		weight: 4,
		arbitrary: fc.record({ type: fc.constant('peek' as const), ...target }),
	},
	{
		weight: 3,
		arbitrary: fc.record({ type: fc.constant('send' as const), ...target }),
	},
	{
		weight: 3,
		arbitrary: fc.record({
			type: fc.constant('subscribe' as const),
			...target,
		}),
	},
	{
		weight: 2,
		arbitrary: fc.record({ type: fc.constant('resolve' as const), id }),
	},
	{
		weight: 3,
		arbitrary: fc.record({
			type: fc.constant('unsubscribe' as const),
			slot: fc.nat({ max: 20 }),
		}),
	},
	{ weight: 5, arbitrary: fc.record({ type: fc.constant('yield' as const) }) },
	{
		weight: 3,
		arbitrary: fc.record({
			type: fc.constant('advance' as const),
			ms: fc.integer({ min: 1, max: 4 }),
		}),
	},
)

type Subscriber = { calls: number; expected: number }
type Entry = {
	value: string
	baseline: string | undefined
	references: number
	eviction: 'none' | 'queued' | { deadline: number }
	handle: Handle | undefined
	subscribers: Subscriber[]
}

/**
 * Models the eviction policy of a family: a member created by any access is
 * queued for eviction, a first mount or a write cancels that, the last release
 * queues it again, and eviction removes it in the next microtask (TTL 0) or
 * after the TTL has elapsed. Kept handles re-resolve to the current member.
 * Writes are visible at once. Each flush notifies the subscribers of a member
 * whose value differs from its baseline: the value it last notified, or held
 * when its first subscription was added.
 */
async function run(
	TTL: number,
	lookup: 'hash' | 'eq',
	operations: Value<typeof operation>[],
) {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
	let creations = 0
	function create(key: Key) {
		creations++
		return primitiveAtom(`${key.id}#${creations}`)
	}
	const family = atomFamily(create, {
		TTL,
		...(lookup === 'hash'
			? { hash: (key: Key) => key.id }
			: { eq: (a: Key, b: Key) => a.id === b.id }),
	})
	const readers = [0, 1, 2].map((key) =>
		derivedAtom((read) => read(family, { id: key })),
	)
	const store = createStore()
	const transient = TTL < 0
	let modelCreations = 0
	let now = 0
	const entries = new Map<number, Entry>()
	const seenHandles = new Map<number, Handle[]>()
	const handles: { id: number; real: Handle; entry: Entry | undefined }[] = []
	const subscriptions: {
		entry: Entry
		subscriber: Subscriber
		dispose: () => void
	}[] = []
	let counter = 0

	function newEntry(key: number, eviction: Entry['eviction']): Entry {
		return {
			value: `${key}#${++modelCreations}`,
			baseline: undefined,
			references: 0,
			eviction,
			handle: undefined,
			subscribers: [],
		}
	}
	function access(key: number) {
		let entry = entries.get(key)
		if (!entry) {
			entry = newEntry(key, TTL === Infinity ? 'none' : 'queued')
			entries.set(key, entry)
		}
		return entry
	}
	const transientEntries = new Set<Entry>()
	const derivedReads = new Map<number, Entry>()
	function readDerived(key: number) {
		const cached = derivedReads.get(key)
		if (transient) {
			if (cached) return cached.value
			const entry = newEntry(key, 'none')
			derivedReads.set(key, entry)
			return entry.value
		}
		if (cached && entries.get(key) === cached) return cached.value
		const entry = access(key)
		derivedReads.set(key, entry)
		return entry.value
	}
	function resolveTarget(step: Target): {
		entry: Entry
		real: Handle | undefined
		key: number
	} {
		if (step.via && handles.length > 0) {
			const handle = defined(handles[step.slot % handles.length])
			return {
				entry: handle.entry ?? access(handle.id),
				real: handle.real,
				key: handle.id,
			}
		}
		return {
			entry: transient ? newEntry(step.id, 'none') : access(step.id),
			real: undefined,
			key: step.id,
		}
	}
	const history: string[] = []
	function report(label: string) {
		return `${label}\n${history.join('\n')}`
	}
	function peek(step: Target, label: string) {
		const { entry, real, key } = resolveTarget(step)
		const actual = real ? real.peek() : store.peek(family, { id: key })
		expect(actual, report(label)).toBe(entry.value)
		expect(
			store.peek(defined(readers[key])),
			report(`${label}: derived reader`),
		).toBe(readDerived(key))
	}
	function send(step: Target) {
		const { entry, real, key } = resolveTarget(step)
		const next = `v${++counter}`
		if (real) real.send(next)
		else store.send(family, { id: key }, next)
		entry.value = next
		entry.eviction = 'none'
	}
	function subscribe(step: Target) {
		const { entry, real, key } = resolveTarget(step)
		const subscriber = { calls: 0, expected: 0 }
		function notify() {
			return subscriber.calls++
		}
		const dispose = real
			? real.subscribe(notify)
			: store.subscribe(family, { id: key }, notify)
		if (entry.references === 0) {
			entry.eviction = 'none'
			entry.baseline = entry.value
		}
		entry.references++
		entry.subscribers.push(subscriber)
		subscriptions.push({ entry, subscriber, dispose })
	}
	function resolve(key: number, label: string) {
		const real = store.resolve(family, { id: key })
		const known = seenHandles.get(key) ?? []
		if (transient) {
			const entry = newEntry(key, 'none')
			transientEntries.add(entry)
			handles.push({ id: key, real, entry })
			expect(known, report(label)).not.toContain(real)
			known.push(real)
		} else {
			const entry = access(key)
			if (entry.handle) expect(real, report(label)).toBe(entry.handle)
			else {
				expect(known, report(label)).not.toContain(real)
				entry.handle = real
				known.push(real)
			}
			handles.push({ id: key, real, entry: undefined })
		}
		seenHandles.set(key, known)
	}
	function unsubscribeSlot(slot: number) {
		const subscription = takeSlot(subscriptions, slot)
		if (!subscription) return
		const { entry, subscriber, dispose } = subscription
		dispose()
		entry.references--
		entry.subscribers.splice(entry.subscribers.indexOf(subscriber), 1)
		if (entry.references === 0 && !transient && TTL !== Infinity)
			entry.eviction = 'queued'
	}
	function flushModel() {
		for (const entry of new Set(subscriptions.map(({ entry }) => entry)))
			if (entry.value !== entry.baseline) {
				entry.baseline = entry.value
				for (const subscriber of entry.subscribers) subscriber.expected++
			}
		for (const [key, entry] of entries)
			if (entry.eviction === 'queued')
				if (TTL === 0) entries.delete(key)
				else entry.eviction = { deadline: now + TTL }
	}
	function advance(ms: number) {
		now += ms
		vi.advanceTimersByTime(ms)
		for (const [key, entry] of entries)
			if (typeof entry.eviction === 'object' && entry.eviction.deadline <= now)
				entries.delete(key)
	}

	try {
		const finish: Value<typeof operation>[] = [
			{ type: 'yield' },
			{ type: 'advance', ms: 10 },
			{ type: 'peek', id: 0, via: false, slot: 0 },
			{ type: 'peek', id: 1, via: false, slot: 0 },
			{ type: 'peek', id: 2, via: false, slot: 0 },
		]
		let index = 0
		function execute(step: Value<typeof operation>) {
			let settled: Promise<void> | undefined
			const label = `step ${index++} ${JSON.stringify(step)}`
			history.push(label)
			switch (step.type) {
				case 'peek':
					peek(step, label)
					break
				case 'send':
					send(step)
					break
				case 'subscribe':
					subscribe(step)
					break
				case 'resolve':
					resolve(step.id, label)
					break
				case 'unsubscribe':
					unsubscribeSlot(step.slot)
					break
				case 'yield':
					flushModel()
					settled = Promise.resolve()
					break
				case 'advance':
					advance(step.ms)
					break
			}
			function verify() {
				expect(creations, report(`${label}: members created`)).toBe(
					modelCreations,
				)
				for (const { subscriber } of subscriptions)
					expect(subscriber.calls, report(`${label}: notifications`)).toBe(
						subscriber.expected,
					)
			}
			if (!settled) return verify()
			return settled.then(verify)
		}
		for (const step of operations) {
			const pending = execute(step)
			if (pending) await pending
		}
		while (subscriptions.length > 0)
			void execute({ type: 'unsubscribe', slot: 0 })
		for (const step of finish) {
			const pending = execute(step)
			if (pending) await pending
		}
	} finally {
		vi.useRealTimers()
	}
}

describe.each([-1, 0, 5, Infinity])('family with TTL %s', (TTL) => {
	it.each(['hash', 'eq'] as const)(
		'follows the eviction policy and keeps handles usable (%s lookup)',
		async (lookup) => {
			await fc.assert(
				fc.asyncProperty(
					fc.array(operation, { maxLength: 40, size: 'max' }),
					(operations) => run(TTL, lookup, operations),
				),
				{ numRuns: 200 },
			)
		},
		15_000,
	)
})
