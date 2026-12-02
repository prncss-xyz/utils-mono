import { id, isoAssert, type SetStateWithReset } from '../functions'
import { untrackedRead } from './effectRead'

export const TRANSIENT = -1

export type FamilyRetention =
	| { type: 'transient' }
	| { type: 'immediate' }
	| { type: 'timed'; ms: number }
	| { type: 'permanent' }

declare const atomValue: unique symbol

export type AtomOptions<S> = {
	readonly [atomValue]?: S
	onMount?: OnMount
	/** Label under which opt-in operation counters report this atom's work. */
	name?: string
}

export type PrimitiveSymbol<S, Args extends unknown[]> = AtomOptions<S> & {
	type: 'primitive'
	getter: (() => S) | S
	readonly args?: Args
}

type DerivedSymbol<S, Args extends unknown[]> = AtomOptions<S> & {
	type: 'derived'
	getter: Getter<S>
	setter: Setter<Args>
}

export type AtomSymbol<S, Args extends unknown[]> =
	| PrimitiveSymbol<S, Args>
	| DerivedSymbol<S, Args>
export type AtomFamily<S, Key, Args extends unknown[]> = {
	type: 'family'
	create: (key: Key) => AtomSymbol<S, Args>
	retention: FamilyRetention
	lookup: FamilyLookup<Key>
}

type FamilyLookup<Key> =
	| { type: 'hash'; hash: (k: Key) => unknown }
	| { type: 'eq'; eq: (a: Key, b: Key) => boolean }

export type AtomFamilyOptions<Key> = { TTL?: number } & (
	| { hash?: Extract<FamilyLookup<Key>, { type: 'hash' }>['hash']; eq?: never }
	| { eq?: Extract<FamilyLookup<Key>, { type: 'eq' }>['eq']; hash?: never }
)

/** A family key argument, optional when the key type admits `undefined`. */
export type KeyArg<Key> = undefined extends Key ? [key?: Key] : [key: Key]
/**
 * Family write arguments. The key may be omitted when its type admits
 * `undefined` and the setter takes no arguments.
 */
type FamilyWriteArgs<Key, Args extends unknown[]> =
	| [key: Key, ...args: Args]
	| (undefined extends Key ? (Args extends [] ? [] : never) : never)
/**
 * Family subscribe arguments. The key may be omitted when its type admits
 * `undefined`.
 */
type FamilySubscribeArgs<Key> =
	| [key: Key, notify: () => void]
	| (undefined extends Key ? [notify: () => void] : never)

/**
 * Reads an atom. Call the `read` passed to a getter or effect tracker only
 * during that function's synchronous execution. Calls after it returns,
 * including after an `await` or from a deferred callback, are unsupported.
 * For asynchronous work, capture atom values during the synchronous call.
 */
export type Read = {
	<S, Key, Args extends unknown[]>(
		symbol: AtomFamily<S, Key, Args>,
		...key: KeyArg<Key>
	): S
	<S, Args extends unknown[]>(symbol: AtomSymbol<S, Args>): S
}
/**
 * A write updates the store at once: every later read, through `peek`, resolved
 * handles, getters or setters, sees it, so `send(x, 1); peek(x)` returns 1 and
 * writes compose. Observers are deferred: subscribers are notified and effects
 * rerun in a flush one microtask later, batched with the other writes made
 * meanwhile. A write made during a flush, such as by a subscriber or an effect,
 * is also visible at once, including to the observers that run later in that
 * flush, and the next flush checks its observers again: one that already ran in
 * that flush runs again only if the value it observes still differs from the
 * one it last saw. The observers of a write made while `onMount` runs are
 * checked within the mount phase instead, as soon as `onMount` returns.
 */
export type Write = {
	<S, Key, Args extends unknown[]>(
		symbol: AtomFamily<S, Key, Args>,
		...args: FamilyWriteArgs<Key, Args>
	): void
	<S, Args extends unknown[]>(symbol: AtomSymbol<S, Args>, ...args: Args): void
}
export type Resolve = {
	<S, Key, Args extends unknown[]>(
		symbol: AtomFamily<S, Key, Args>,
		...key: KeyArg<Key>
	): ResolvedAtom<S, Args>
	<S, Args extends unknown[]>(
		symbol: AtomSymbol<S, Args>,
	): ResolvedAtom<S, Args>
}
/**
 * Each call owns a reference and returns an independently idempotent disposer.
 * Callbacks report value changes, not invalidation. A subscribed atom keeps a
 * baseline: the value it last delivered, or the one it held when a callback was
 * registered while none was, which notifies nobody. A flush that follows a
 * write reaching the atom compares its current value with the baseline under
 * `Object.is`, which is reference equality, not deep equality. When they
 * differ, the value becomes the baseline and the distinct active callbacks run
 * once, and `peek` in a callback returns the current value. Writes that leave
 * the value equal to the baseline by the flush, directly or through derived
 * atoms, run none, and reads made before the flush do not consume a change.
 * Only the final reference removes a callback and releases its subscription
 * ownership. Delivery uses a snapshot taken before changed values are computed:
 * callbacks registered later, including by the cleanup of a resource that
 * computation released, wait for a later change, and callbacks removed before
 * their turn are skipped even if re-registered. Resolved handles share this
 * contract.
 */
export type Subscribe = {
	<S, Key, Args extends unknown[]>(
		symbol: AtomFamily<S, Key, Args>,
		...args: FamilySubscribeArgs<Key>
	): () => void
	<S, Args extends unknown[]>(
		symbol: AtomSymbol<S, Args>,
		notify: () => void,
	): () => void
}
/**
 * `peek` returns current values and `send` writes at once, and neither runs
 * observers synchronously. See `Write` for when observers run, and `settled`
 * to wait for them.
 */
export type Store = {
	peek: Read
	send: Write
	resolve: Resolve
	subscribe: Subscribe
	mountEffect: (effect: EffectAtom) => () => void
	/**
	 * Resolves once the store is settled: no observer or lifecycle work is
	 * queued and no flush is running, including the later flushes that observe
	 * writes made during a flush, such as by subscribers and effects. A write is
	 * visible at once, but the store settles only once its observers have run.
	 * Called on a settled store, it resolves without waiting for a flush. Timed
	 * family evictions and timers started by callbacks are not awaited. It only
	 * reports that queued work has run: writes are not grouped into a
	 * transaction and none is undone. New writes can follow before an `await`
	 * resumes.
	 */
	settled: () => Promise<void>
}

export type Hydrate = readonly HydrateEntry[]
type HydrateEntry =
	| readonly [symbol: AtomSymbol<any, any>, ...args: any[]]
	| readonly [symbol: AtomSymbol<never, any>, ...args: any[]]
	| readonly [symbol: AtomFamily<any, any, any>, key: any, ...args: any[]]
	| readonly [symbol: AtomFamily<never, any, any>, key: any, ...args: any[]]
type ValidHydrateEntry<Entry> = Entry extends readonly [
	infer Symbol extends AtomFamily<any, any, any> | AtomFamily<never, any, any>,
	...unknown[],
]
	? [Symbol] extends [AtomFamily<infer _Value, infer Key, infer Args>]
		? readonly [Symbol, Key, ...Args]
		: never
	: Entry extends readonly [
				infer Symbol extends AtomSymbol<any, any> | AtomSymbol<never, any>,
				...unknown[],
		  ]
		? [Symbol] extends [AtomSymbol<infer _Value, infer Args>]
			? readonly [Symbol, ...Args]
			: never
		: never
export type ValidHydrate<Entries extends readonly (readonly unknown[])[]> = {
	readonly [Index in keyof Entries]: ValidHydrateEntry<Entries[Index]>
}
type Getter<S> = (read: Read) => S
type Setter<Args extends unknown[]> = (
	read: Read,
	write: Write,
	...args: Args
) => void
export type MountEffect = (effect: EffectAtom) => void
export type EffectTracker<S = void | (() => void)> = (read: Read) => S
export type EffectBody<S> = (
	next: S,
	last: S | undefined,
	read: Read,
	write: Write,
	mountEffect: MountEffect,
) => void | (() => void)
export type EffectAtom = { type: 'effect'; body: OnMount }

/**
 * Only the tracker declares dependencies. Call its `read` only during its
 * synchronous execution; calls after it returns, including after an `await` or
 * from a deferred callback, are unsupported. For asynchronous work, capture
 * atom values during the synchronous call. A mounted effect runs in a flush,
 * then reruns in a later flush only when a value that its tracked reads
 * returned in its previous run differs from the current one under `Object.is`.
 * The body receives an untracked `read` that reads current values, including
 * from deferred work. The previous tracked value is scoped to each store's
 * mounted lifecycle and is undefined on its first run. With one argument, the
 * callback's reads are tracked.
 */
export function effectAtom<S>(
	tracker: EffectTracker<S>,
	body: EffectBody<S>,
): EffectAtom
export function effectAtom(tracker: EffectTracker): EffectAtom
export function effectAtom<S>(
	tracker: EffectTracker<S> | EffectTracker,
	body?: EffectBody<S>,
): EffectAtom {
	if (body) {
		return {
			type: 'effect',
			body: (_read, _write, mountEffect) => {
				let last: S | undefined
				mountEffect({
					type: 'effect',
					body: (read, write, mountEffect) => {
						const next = (tracker as EffectTracker<S>)(read)
						const cleanup = body(
							next,
							last,
							untrackedRead(read),
							write,
							mountEffect,
						)
						last = next
						return cleanup
					},
				})
			},
		}
	}
	return { type: 'effect', body: (read) => (tracker as EffectTracker)(read) }
}

/** Runs in the effect microtask after the first subscription; cleans up on last release. */
export type OnMount = (
	read: Read,
	write: Write,
	mountEffect: MountEffect,
) => void | (() => void)

export type ResolvedAtom<S, Args extends unknown[]> = {
	peek: () => S
	send: (...args: Args) => void
	subscribe: (notify: () => void) => () => void
}

/**
 * Creates a primitive whose initializer may read external state, such as the
 * clock or storage, and allocate new values. It must not modify existing or
 * external state, trigger actions, or acquire resources requiring cleanup.
 *
 * The initializer runs when the primitive's value is first needed in a store
 * and again on `RESET`. It must also be safe to invoke repeatedly and discard
 * its results, permitting future dry runs. Dry-run and actual initialization
 * values may differ; matching values or reuse of results are not guaranteed.
 * Functional updates must be pure functions of their previous value.
 */
export function primitiveAtom<S>(
	getter: S | (() => S),
	opts?: AtomOptions<NoInfer<S>>,
): AtomSymbol<S, [SetStateWithReset<S>]> {
	return {
		type: 'primitive' as const,
		getter,
		...opts,
	}
}

export function noread(): never {
	throw new Error('you cannot read this atom')
}

function nowrite(): never {
	throw new Error('you cannot write this atom')
}

/**
 * Getters and setters of readable derived atoms must be pure except for calls
 * to their supplied `read` and `write` functions. Results and write arguments
 * must depend only on their arguments and values obtained through `read`.
 * They must not mutate existing values or captured state, read mutable external
 * state such as `Date.now()` or storage, or perform I/O directly. This also
 * applies to callbacks they invoke. Purity is a caller contract, not a type or
 * runtime check.
 *
 * A write-only derived atom, created with a null or undefined getter, is a
 * command. Its setter may perform impure actions. A readable atom's setter can
 * trigger those actions by calling `write(command, ...args)`. Initializers may
 * read external state under the contract documented on {@link primitiveAtom}.
 * Mount callbacks, effects, and cleanups may also perform impure actions.
 *
 * The runtime may run a getter any number of times and reuses its last result
 * while no dependency has changed. A getter must not write, subscribe, peek, or
 * mount through the store by any other route: the store asserts that no getter
 * is running when one of those calls is made. After a getter throws, the store
 * is left in an undefined state and must not be used further. A getter that reads itself, directly or through other getters, is
 * rejected as a cyclic dependency. A promise returned by a getter is a plain
 * value: there is no cancellation, staleness handling, or Suspense support.
 *
 * Call the getter's `read` only during its synchronous execution. Calls after
 * it returns, including after an `await` or from a deferred callback, are
 * unsupported. For asynchronous work, capture atom values during the
 * synchronous call.
 *
 * Infers setter arguments as a tuple. When specifying the value type explicitly,
 * also specify the argument tuple (for example, derivedAtom<number, [n: number]>).
 * Omitting the setter creates a read-only atom.
 */
export function derivedAtom<S = never>(
	getter: Getter<S> | null | undefined,
	setter?: null | undefined,
	opts?: AtomOptions<NoInfer<S>>,
): AtomSymbol<S, never>
export function derivedAtom<S = never, Args extends unknown[] = []>(
	getter: Getter<S> | null | undefined,
	setter: Setter<Args>,
	opts?: AtomOptions<NoInfer<S>>,
): AtomSymbol<S, Args>
export function derivedAtom<S = never>(
	getter: Getter<S> | null | undefined,
	setter?: Setter<any> | null | undefined,
	opts?: AtomOptions<NoInfer<S>>,
): AtomSymbol<S, any> {
	return {
		type: 'derived' as const,
		getter: getter ?? noread,
		setter: setter ?? nowrite,
		...opts,
	}
}

function familyRetention(TTL: number): FamilyRetention {
	isoAssert(!Number.isNaN(TTL), 'atomFamily TTL must not be NaN')
	if (TTL < 0) return { type: 'transient' }
	if (TTL === 0) return { type: 'immediate' }
	if (TTL < Infinity) return { type: 'timed', ms: TTL }
	return { type: 'permanent' }
}

/**
 * Negative TTL values, such as `TRANSIENT`, are transient: every family lookup
 * creates a fresh member, even for the same key in the same microtask or while
 * an earlier member is mounted, and a resolved handle keeps addressing its own
 * member. Other values cache members by key, and lookups reuse a member until
 * it is evicted: TTL 0 evicts an unmounted member in the next eviction
 * microtask, a positive finite TTL evicts it that many milliseconds after it
 * was created or last released, and Infinity never evicts it. NaN is invalid.
 * With TTL 0, a first render can peek before eviction and subscribe
 * afterward; its re-resolving handle reaches a new entry, costing one
 * recreation and possibly an extra render for lazy primitives.
 *
 * In a non-transient family, writing to a primitive or readable derived member,
 * including through hydration, retains the member and its value until it has
 * been mounted and then completely unmounted, that is, until its last mount
 * reference is released. Until then it survives flushes and elapsed TTLs, even
 * if it never mounts, and family lookups reach it with the written value.
 * After that complete unmount, its TTL applies again from the release; a later
 * write retains it again in the same way. A written member that never mounts is
 * therefore never evicted, and the store offers no explicit removal. Invoking
 * the setter of a write-only derived member retains nothing in that member;
 * readable members the setter writes follow these rules. Transient families
 * make no such promise: a later lookup creates a fresh member, which need not
 * hold a written or hydrated value.
 *
 * The `create` factory must return a fresh, unique symbol on every call,
 * including when it recreates the same key after an eviction.
 * Keys are matched either by `hash` (default: identity), stored in a Map, or by
 * `eq`, stored as key/value pairs and resolved to the first stored key for which
 * `eq(stored, key)` holds; `hash` and `eq` are mutually exclusive. `eq` lookup is a
 * linear scan, and stored keys are kept by reference, so they must not be mutated.
 */
export function atomFamily<S, K, Args extends unknown[]>(
	create: (key: K) => AtomSymbol<S, Args>,
	opts?: AtomFamilyOptions<K>,
): AtomFamily<S, K, Args> {
	isoAssert(
		!(opts?.hash && opts?.eq),
		'atomFamily accepts either hash or eq, not both',
	)
	return {
		type: 'family' as const,
		create,
		retention: familyRetention(opts?.TTL ?? 0),
		lookup: opts?.eq
			? { type: 'eq', eq: opts.eq }
			: { type: 'hash', hash: opts?.hash ?? id },
	}
}

export function hydrate<S, Key, Args extends unknown[]>(
	symbol: AtomFamily<S, Key, Args>,
	key: NoInfer<Key>,
	...args: NoInfer<Args>
): readonly [AtomFamily<S, Key, Args>, Key, ...Args]
export function hydrate<S, Args extends unknown[]>(
	symbol: AtomSymbol<S, Args>,
	...args: NoInfer<Args>
): readonly [AtomSymbol<S, Args>, ...Args]
export function hydrate(
	symbol: AtomSymbol<any, any> | AtomFamily<any, any, any>,
	...rest: unknown[]
) {
	isoAssert(
		symbol.type === 'primitive' ||
			symbol.type === 'derived' ||
			symbol.type === 'family',
		'effect atoms have no value',
	)
	return [symbol, ...rest] as const
}
