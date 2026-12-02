import { isoAssert } from '../../functions'
import {
	type AtomFamily,
	type AtomSymbol,
	type EffectAtom,
	type Read,
	type Write,
} from '../atoms'
import {
	type FamilyStorage,
	type FlushPhase,
	type Instance,
	type Tasks,
} from './types'

/**
 * Work counted by opt-in instrumentation:
 * - `getters`: derived getter runs.
 * - `invalidations`: instances reached by change propagation in a flush.
 * - `validations`: dependency validations of derived instances marked
 *   `check`, or unmounted and not yet validated at the current epoch.
 * - `notifications`: subscription callback calls.
 * - `effects`: effect calls.
 * - `cleanups`: calls of cleanups returned by `onMount` or effects.
 */
export type Operation =
	| 'getters'
	| 'invalidations'
	| 'validations'
	| 'notifications'
	| 'effects'
	| 'cleanups'

type OperationCounts = Record<Operation, number>

export type StoreState = {
	instances: WeakMap<AtomSymbol<any, any> | EffectAtom, Instance<any>>
	families: WeakMap<AtomFamily<any, any, any>, FamilyStorage<any, any>>
	epoch: number
	/**
	 * Opt-in operation counters, in total and by atom name; `undefined`
	 * disables counting. They hold only numbers and strings, so they never keep
	 * an instance or a symbol alive.
	 */
	instrumentation:
		| {
				totals: OperationCounts
				byName: Map<string, Partial<OperationCounts>>
		  }
		| undefined
	/** Invalidates completed mount walks after writes or retention changes. */
	mountRevision: number
	/** Test instrumentation counting mount traversal calls, including cache hits. */
	mountWalks: number
	tasks: Tasks | undefined
	/**
	 * The emptied tasks of the last completed flush, taken by the next
	 * `getTasks`, so that collections that usually stay empty are not
	 * reallocated by every flush.
	 */
	spareTasks: Tasks | undefined
	phase: FlushPhase
	/**
	 * The promise shared by `settled` calls made while work is queued or a flush
	 * runs, resolved by the first flush that ends with nothing queued.
	 */
	settling: { promise: Promise<void>; resolve: () => void } | undefined
	hydrating: boolean
	/** Getter runs in progress; store calls other than `read` are rejected meanwhile. */
	evaluatingGetters: number
	read: Read
	write: Write
	scheduleFlush: () => void
}

export function createState(
	wiring: Pick<StoreState, 'read' | 'write' | 'scheduleFlush'>,
): StoreState {
	isoAssert(wiring.read)
	isoAssert(wiring.write)
	isoAssert(wiring.scheduleFlush)
	return {
		instances: new WeakMap(),
		families: new WeakMap(),
		epoch: 0,
		instrumentation: undefined,
		mountRevision: 0,
		mountWalks: 0,
		tasks: undefined,
		spareTasks: undefined,
		phase: {
			mounts: undefined,
			effects: undefined,
			runningEffect: undefined,
			familyEvictions: undefined,
			changes: undefined,
			teardowns: undefined,
			droppedEdges: undefined,
		},
		settling: undefined,
		hydrating: true,
		evaluatingGetters: 0,
		...wiring,
	}
}

export function assertOutsideGetter(state: StoreState) {
	isoAssert(state.evaluatingGetters === 0, 'getters must not call the store')
}

function getTasks(state: StoreState): Tasks {
	if (state.tasks) return state.tasks
	state.tasks = state.spareTasks ?? {
		mounts: new Set(),
		changes: new Set(),
		effects: new Set(),
		pendingFamilyEvictions: new Set(),
	}
	state.spareTasks = undefined
	if (!state.hydrating) state.scheduleFlush()
	return state.tasks
}

/**
 * Keeps the tasks of a completed flush for the next `getTasks`. The flush
 * must have drained every collection and ended its phase.
 */
export function recycleTasks(state: StoreState, tasks: Tasks) {
	const { phase } = state
	isoAssert(
		phase.mounts === undefined &&
			phase.effects === undefined &&
			phase.runningEffect === undefined &&
			phase.familyEvictions === undefined &&
			phase.changes === undefined &&
			phase.teardowns === undefined &&
			phase.droppedEdges === undefined,
	)
	isoAssert(
		tasks.mounts.size === 0 &&
			tasks.changes.size === 0 &&
			tasks.effects.size === 0 &&
			tasks.pendingFamilyEvictions.size === 0,
	)
	state.spareTasks = tasks
}

/**
 * Returns a resolved promise when no work is queued and no flush runs;
 * otherwise the promise that the flush ending with nothing queued resolves.
 */
export function whenSettled(state: StoreState): Promise<void> {
	if (state.tasks === undefined && state.phase.mounts === undefined)
		return Promise.resolve()
	if (!state.settling) {
		let resolve!: () => void
		const promise = new Promise<void>((done) => {
			resolve = done
		})
		state.settling = { promise, resolve }
	}
	return state.settling.promise
}

/** Called at the end of a flush; resolves `settling` if nothing is queued. */
export function resolveSettled(state: StoreState) {
	const { settling } = state
	if (settling === undefined || state.tasks !== undefined) return
	state.settling = undefined
	settling.resolve()
}

export function queueMount(state: StoreState, instance: Instance<any>) {
	;(state.phase.mounts ?? getTasks(state).mounts).add(instance)
}

export function queueEffect<S>(state: StoreState, instance: Instance<S>) {
	if (instance.symbol.type !== 'effect') return
	;(state.phase.effects ?? getTasks(state).effects).add(instance)
}

export function queueEviction(state: StoreState, instance: Instance<any>) {
	getTasks(state).pendingFamilyEvictions.add(instance)
}

export function queueChange(state: StoreState, instance: Instance<any>) {
	;(state.phase.changes ?? getTasks(state).changes).add(instance)
}

export function cancelEviction<S>(state: StoreState, instance: Instance<S>) {
	state.tasks?.pendingFamilyEvictions.delete(instance)
	state.phase.familyEvictions?.delete(instance)
	if (instance.familyRemovalTimeout !== undefined) {
		clearTimeout(instance.familyRemovalTimeout)
		instance.familyRemovalTimeout = undefined
	}
}

/**
 * Publishes a change of this instance's value: bumps its version and
 * advances `epoch` so unmounted dependants re-check their dependencies.
 * Primitive writes and evictions use it; derived recomputes use
 * `advanceDerivedVersion`, which never advances `epoch`.
 */
export function publishChange<S>(state: StoreState, instance: Instance<S>) {
	instance.version++
	state.epoch++
	state.mountRevision++
}

export function advanceDerivedVersion<S>(
	state: StoreState,
	instance: Instance<S>,
) {
	instance.version++
}

export function countOperation(
	state: StoreState,
	operation: Operation,
	symbol: AtomSymbol<any, any> | EffectAtom,
) {
	const instrumentation = state.instrumentation
	if (instrumentation === undefined) return
	instrumentation.totals[operation]++
	const name = symbol.type === 'effect' ? undefined : symbol.name
	if (name === undefined) return
	let named = instrumentation.byName.get(name)
	if (named === undefined) {
		named = {}
		instrumentation.byName.set(name, named)
	}
	named[operation] = (named[operation] ?? 0) + 1
}
