import { invariant } from '../../functions'
import { type AtomFamily, type AtomSymbol, type Read } from '../atoms'
import {
	dependencies,
	dependencyVersions,
	hasDependency,
	dependencyCount,
	consumers,
	mountedDependencies,
	hasMountedDependency,
	mountedDependencyCount,
	resetDependencies,
	recordDependency,
	addMountedEdge,
	removeMountedEdge,
	detachMountedEdges,
	owners,
	ownerReferences,
	releaseOwner,
} from './graph'
import { getInstance } from './registry'
import {
	type StoreState,
	queueMount,
	queueEffect,
	queueEviction,
	cancelEviction,
	advanceDerivedVersion,
	countOperation,
} from './state'
import { type Instance, type MountLifecycle } from './types'

/**
 * `peekInstance` must run while the instance is still unmounted, so that a
 * stale unmounted cache is revalidated before it starts receiving updates.
 * A nested retain during that peek is counted by the post-increment. An
 * instance retained again before its deferred teardown keeps its mount
 * lifecycle, and its children resume the runs they skipped meanwhile.
 */
export function retain<S>(state: StoreState, instance: Instance<S>) {
	const stack = [retainInstance(state, instance)]
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const next = top.next()
		if (next.done) stack.pop()
		else stack.push(retainInstance(state, next.value))
	}
}

function* retainInstance(state: StoreState, instance: Instance<any>) {
	if (instance.mountCount === 0) {
		cancelEviction(state, instance)
		if (instance.symbol.type === 'effect') resetDependencies(instance)
		else peekInstance(state, instance)
	}
	if (instance.mountCount++ > 0) return
	state.mountRevision++
	yield* mountedDepsToRetain(state, instance)
	invariant(instance.mountCount > 0)
	queueMount(state, instance)
	queueEffect(state, instance)
	if (instance.mountLifecycle) requeueChildren(state, instance.mountLifecycle)
}

function requeueChildren(state: StoreState, lifecycle: MountLifecycle) {
	for (const child of lifecycle.children) {
		queueEffect(state, child)
		if (child.effectLifecycle) requeueChildren(state, child.effectLifecycle)
	}
}

/**
 * Within a flush, every release on behalf of `holder`, a consumer or an
 * owner, records the dropped edge, which orders the deferred teardowns.
 *
 * Within a flush, an instance that such a release leaves unmounted with a
 * mount lifecycle from its `onMount` keeps it until `drainTeardowns`, so
 * that one retained again in the same flush is not unmounted and mounted
 * again. Without `onMount`, the teardown has no observable effect and runs at
 * once. The last release by a subscription or an effect handle follows the
 * same rule while a mount or an effect is still queued, or an effect that
 * does not belong to the instance is running, since it may retain the
 * instance again. Otherwise it tears down the instance at once, after the
 * deferred teardowns, so that consumers still go first; what it leaves
 * unmounted follows the rule above.
 */
export function release<S>(
	state: StoreState,
	instance: Instance<S>,
	holder?: Instance<any>,
) {
	const stack = [{ instance, steps: releaseInstance(state, instance, holder) }]
	for (let current = stack.at(-1); current; current = stack.at(-1)) {
		const next = current.steps.next()
		if (next.done) stack.pop()
		else
			stack.push({
				instance: next.value,
				steps: releaseInstance(state, next.value, current.instance),
			})
	}
}

function* releaseInstance(
	state: StoreState,
	instance: Instance<any>,
	holder: Instance<any> | undefined,
): Generator<Instance<any>> {
	const { teardowns } = state.phase
	const mayRetainAgain =
		teardowns !== undefined &&
		(holder !== undefined || hasQueuedWork(state, instance))
	if (teardowns) orderTeardown(state, instance, holder)
	if (--instance.mountCount > 0) return
	state.mountRevision++
	const mountedDeps = detachMountedEdges(instance)
	if (
		mayRetainAgain &&
		instance.mountLifecycle &&
		instance.symbol.type !== 'effect' &&
		instance.symbol.onMount
	)
		teardowns.push(instance)
	else yield* teardownInstance(state, instance)
	if (instance.familyEntry) queueEviction(state, instance)
	yield* mountedDeps
}

function orderTeardown(
	state: StoreState,
	instance: Instance<any>,
	holder: Instance<any> | undefined,
) {
	if (holder) recordDroppedEdge(state, holder, instance)
	else if (instance.mountCount === 1 && !hasQueuedWork(state, instance))
		drainTeardowns(state)
}

function hasQueuedWork(state: StoreState, instance: Instance<any>) {
	const { mounts, effects, runningEffect } = state.phase
	invariant(mounts && effects)
	return (
		mounts.size > 0 ||
		effects.size > 0 ||
		(runningEffect !== undefined && !ownsEffect(instance, runningEffect))
	)
}

function ownsEffect(owner: Instance<any>, effect: Instance<any>) {
	const visited = new Set<Instance<any>>()
	function visit(current: Instance<any>): boolean {
		if (current === owner) return true
		if (visited.has(current)) return false
		visited.add(current)
		for (const parent of owners(current)) if (visit(parent)) return true
		return false
	}
	return visit(effect)
}

function recordDroppedEdge(
	state: StoreState,
	holder: Instance<any>,
	instance: Instance<any>,
) {
	const { droppedEdges } = state.phase
	invariant(droppedEdges)
	droppedEdges.push(holder, instance)
}

/**
 * Whether only owners released in this flush, whose teardown is deferred,
 * still retain the effect, directly or through other such effects.
 */
export function isOrphaned(instance: Instance<any>): boolean {
	return heldOnlyByOwners(instance) && isOrphanedWith(instance, new Map())
}

function heldOnlyByOwners(instance: Instance<any>) {
	let references = 0
	for (const [, count] of ownerReferences(instance)) references += count
	return references === instance.mountCount
}

/** `memo` keeps each owner effect checked once when owners share ancestors. */
function isOrphanedWith(
	instance: Instance<any>,
	memo: Map<Instance<any>, boolean>,
): boolean {
	if (!heldOnlyByOwners(instance)) return false
	const known = memo.get(instance)
	if (known !== undefined) return known
	let orphaned = true
	for (const owner of owners(instance)) {
		if (owner.mountCount === 0) continue
		if (owner.symbol.type !== 'effect' || !isOrphanedWith(owner, memo)) {
			orphaned = false
			break
		}
	}
	memo.set(instance, orphaned)
	return orphaned
}

/**
 * Tears down the instances whose teardown `release` deferred and that are
 * still unmounted. Several are torn down in one pass over what they reach,
 * consumers and owners first, which also tears down in order the instances
 * whose teardown the pass itself defers.
 */
export function drainTeardowns(state: StoreState) {
	const { teardowns, droppedEdges } = state.phase
	invariant(teardowns && droppedEdges)
	const pending = teardowns.splice(0).filter(isPendingTeardown)
	const order =
		pending.length > 1 ? consumersFirst(pending, droppedEdges) : pending
	for (const instance of order)
		if (isPendingTeardown(instance)) teardown(state, instance)
}

function isPendingTeardown(instance: Instance<any>) {
	return instance.mountCount === 0 && instance.mountLifecycle !== undefined
}

/**
 * The instances reached from `roots` through mounted edges, owned children
 * and the edges dropped in this flush, each before the instances it reaches.
 */
function consumersFirst(roots: Instance<any>[], droppedEdges: Instance<any>[]) {
	const dropped = new Map<Instance<any>, Instance<any>[]>()
	for (let index = 0; index < droppedEdges.length; index += 2) {
		const holder = droppedEdges[index]
		const instance = droppedEdges[index + 1]
		// Stryker disable next-line CallExpression: droppedEdges only grows by push(holder, instance) in recordDroppedEdge, so an even index below its length holds an instance
		invariant(holder)
		// Stryker disable next-line CallExpression: droppedEdges only grows by push(holder, instance) in recordDroppedEdge, so its length is even and index + 1 holds an instance
		invariant(instance)
		const held = dropped.get(holder)
		if (held) held.push(instance)
		else dropped.set(holder, [instance])
	}
	const order: Instance<any>[] = []
	const visited = new Set<Instance<any>>()
	function* visit(instance: Instance<any>) {
		if (visited.has(instance)) return
		visited.add(instance)
		yield* mountedDependencies(instance)
		const lifecycle = instance.mountLifecycle ?? instance.effectLifecycle
		yield* lifecycle?.children ?? []
		yield* dropped.get(instance) ?? []
		order.push(instance)
	}
	for (const root of roots) {
		const stack = [visit(root)]
		for (let top = stack.at(-1); top; top = stack.at(-1)) {
			const next = top.next()
			if (next.done) stack.pop()
			else stack.push(visit(next.value))
		}
	}
	return order.reverse()
}

/**
 * Links the dependencies the instance reads and, within a flush, unlinks those
 * it no longer reads. Outside a flush, it keeps them until a flush reconciles
 * the instance, so that a read never runs lifecycle work.
 */
export function syncMountedDeps<S>(state: StoreState, instance: Instance<S>) {
	for (const dep of mountedDepsToRetain(state, instance)) retain(state, dep)
}

function* mountedDepsToRetain(state: StoreState, instance: Instance<any>) {
	let linked = false
	for (const dep of dependencies(instance)) {
		invariant(instance.mountCount > 0)
		if (hasMountedDependency(instance, dep)) continue
		assertOwnershipEdge(instance, dep)
		addMountedEdge(instance, dep)
		yield dep
		linked = true
	}
	if (!linked && dependencyCount(instance) === mountedDependencyCount(instance))
		return
	if (!state.phase.teardowns) return
	for (const dep of mountedDependencies(instance)) {
		if (hasDependency(instance, dep)) continue
		pruneMountedDeps(state, instance)
		return
	}
}

function pruneMountedDeps<S>(state: StoreState, instance: Instance<S>) {
	for (const dep of Array.from(mountedDependencies(instance))) {
		if (instance.mountCount === 0) return
		if (!hasDependency(instance, dep)) unlink(state, instance, dep)
	}
}

export function link<S>(
	state: StoreState,
	instance: Instance<S>,
	dep: Instance<any>,
) {
	assertOwnershipEdge(instance, dep)
	addMountedEdge(instance, dep)
	retain(state, dep)
}

/**
 * Releases the dependency at once but defers the teardown of what it leaves
 * unmounted. An instance unlinks only within a flush, after recomputing or
 * when the flush reconciles it, and until that flush settles any mounted
 * instance may still read the dependency again: another consumer of the
 * changed values, another subscription root, or a queued effect. Releasing at
 * once keeps an instance that no mounted instance reads out of reconciliation.
 */
function unlink<S>(
	state: StoreState,
	instance: Instance<S>,
	dep: Instance<any>,
) {
	if (!hasMountedDependency(instance, dep)) return
	invariant(instance.freshness.type === 'clean')
	invariant(state.phase.teardowns, 'unlink outside flush')
	removeMountedEdge(instance, dep)
	release(state, dep, instance)
}

export function assertOwnershipEdge(
	owner: Instance<any>,
	target: Instance<any>,
) {
	const visited = new Set<Instance<any>>()
	const stack: Iterator<Instance<any>>[] = [[owner][Symbol.iterator]()]
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const next = top.next()
		if (next.done) {
			stack.pop()
			continue
		}
		const current = next.value
		invariant(current !== target, 'cyclic effect ownership')
		if (visited.has(current)) continue
		visited.add(current)
		stack.push(consumers(current)[Symbol.iterator]())
		stack.push(owners(current)[Symbol.iterator]())
	}
}

export function releaseChildren(
	state: StoreState,
	owner: Instance<any>,
	lifecycle: MountLifecycle,
) {
	for (
		let child = lifecycle.children.pop();
		child;
		child = lifecycle.children.pop()
	) {
		releaseOwner(child, owner)
		release(state, child, owner)
	}
}

function teardown(state: StoreState, instance: Instance<any>) {
	for (const child of teardownInstance(state, instance))
		release(state, child, instance)
}

function* teardownInstance(state: StoreState, instance: Instance<any>) {
	const lifecycle = instance.effectLifecycle ?? instance.mountLifecycle
	instance.effectLifecycle = undefined
	instance.mountLifecycle = undefined
	if (!lifecycle) return
	lifecycle.active = false
	for (
		let child = lifecycle.children.pop();
		child;
		child = lifecycle.children.pop()
	) {
		releaseOwner(child, instance)
		yield child
	}
	const cleanup = lifecycle.cleanup
	lifecycle.cleanup = undefined
	callCleanup(state, instance, cleanup)
}

export function callCleanup(
	state: StoreState,
	instance: Instance<any>,
	cleanup: (() => void) | undefined,
) {
	if (cleanup === undefined) return
	countOperation(state, 'cleanups', instance.symbol)
	cleanup()
}

/**
 * Marks the derived consumers of a primitive whose value changed dirty, and the
 * mounted derived instances they reach `check`, so that the next read
 * recomputes them only if a dependency's version changed. A `check` consumer
 * of the primitive becomes dirty. The walk does not pass an instance that was
 * already stale, since the walk that made it stale marked what it reaches, and
 * a clean instance validated its dependencies since.
 */
export function invalidate(source: Instance<any>) {
	// Stryker disable next-line ArrayDeclaration: a seeded non-instance is popped last and consumers() of it is the empty noEdges, so it marks nothing
	const stack: Instance<any>[] = []
	for (const sub of consumers(source)) {
		if (sub.symbol.type !== 'derived') continue
		if (sub.freshness.type === 'clean') stack.push(sub)
		sub.freshness = { type: 'dirty' }
	}
	for (let current = stack.pop(); current; current = stack.pop()) {
		for (const sub of consumers(current)) {
			if (sub.symbol.type !== 'derived' || sub.freshness.type !== 'clean')
				continue
			sub.freshness = { type: 'check' }
			stack.push(sub)
		}
	}
}

export function peekInstance<S>(state: StoreState, instance: Instance<S>) {
	invariant(instance.freshness.type !== 'evaluating', 'cyclic atom dependency')
	const { symbol } = instance
	invariant(symbol.type !== 'effect', 'effect atoms have no value')
	if (symbol.type === 'derived' && instance.freshness.type !== 'dirty') {
		if (isFresh(state, instance)) return instance.value
		revalidate(state, instance)
	}
	if (instance.freshness.type === 'dirty') {
		invariant(symbol.type === 'derived')
		instance.freshness = { type: 'evaluating' }
		resetDependencies(instance)
		const read = (<T, Key, Args extends unknown[]>(
			target: AtomFamily<T, Key, Args> | AtomSymbol<T, Args>,
			key?: Key,
		) => {
			const dep = getInstance(state, target, key)
			const value = peekInstance(state, dep)
			recordDependency(instance, dep, dep.version)
			return value
		}) as Read
		const previous = instance.value
		countOperation(state, 'getters', symbol)
		state.evaluatingGetters++
		const next = symbol.getter(read)
		state.evaluatingGetters--
		instance.value = next
		if (!Object.is(next, previous)) advanceDerivedVersion(state, instance)
		instance.freshness = { type: 'clean', validatedAt: state.epoch }
		if (instance.mountCount > 0) syncMountedDeps(state, instance)
		return instance.value
	}
	return instance.value
}

/**
 * Whether the instance is clean and either mounted or already validated at
 * the current epoch. It must be re-checked after `validateDependencies`, because
 * nested peeks can mount or revalidate the instance.
 */
function isFresh<S>(state: StoreState, instance: Instance<S>) {
	return (
		instance.freshness.type === 'clean' &&
		(instance.mountCount > 0 || instance.freshness.validatedAt === state.epoch)
	)
}

/** Settles a `check` instance, or an unmounted one not validated this epoch. */
function revalidate<S>(state: StoreState, instance: Instance<S>) {
	const stack = [validateDependencies(state, instance)]
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const next = top.next()
		if (next.done) stack.pop()
		else stack.push(validateDependencies(state, next.value))
	}
}

function* validateDependencies(state: StoreState, instance: Instance<any>) {
	invariant(
		instance.freshness.type === 'clean' || instance.freshness.type === 'check',
	)
	countOperation(state, 'validations', instance.symbol)
	let current = true
	for (const [dep, version] of dependencyVersions(instance)) {
		if (dep.version !== version) {
			current = false
			break
		}
		if (
			dep.symbol.type === 'derived' &&
			dep.freshness.type !== 'dirty' &&
			!isFresh(state, dep)
		) {
			invariant(dep.freshness.type !== 'evaluating', 'cyclic atom dependency')
			yield dep
		}
		peekInstance(state, dep)
		if (dep.version !== version) {
			current = false
			break
		}
	}
	if (isFresh(state, instance)) return
	if (current) instance.freshness = { type: 'clean', validatedAt: state.epoch }
	else instance.freshness = { type: 'dirty' }
}
