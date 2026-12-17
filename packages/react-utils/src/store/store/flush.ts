import { exhaustive, invariant } from '../../functions'
import { type Read, type MountEffect } from '../atoms'
import { associateUntrackedRead } from '../effectRead'
import {
	peekInstance,
	retain,
	link,
	syncMountedDeps,
	releaseChildren,
	drainTeardowns,
	isOrphaned,
	callCleanup,
	assertOwnershipEdge,
} from './engine'
import {
	addOwner,
	consumers,
	dependencies,
	hasMountedDependency,
	resetDependencies,
	recordDependency,
} from './graph'
import { evict, getInstance, getEffectInstance } from './registry'
import {
	type StoreState,
	queueEffect,
	countOperation,
	recycleTasks,
	resolveSettled,
} from './state'
import {
	type Delivery,
	type EffectLifecycle,
	type Instance,
	type MountLifecycle,
} from './types'

/**
 * Collects the instances that the mounted edges reach from the changed
 * primitives, queues the reached effects, and the reached mounted derived
 * instances in `reconciles`.
 */
function collect<S>(
	state: StoreState,
	instance: Instance<S>,
	affected: Set<Instance<any>>,
	reconciles: Set<Instance<any>>,
) {
	const stack = [collectInstance(state, instance, affected, reconciles)]
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const next = top.next()
		if (next.done) stack.pop()
		else stack.push(collectInstance(state, next.value, affected, reconciles))
	}
}

function* collectInstance(
	state: StoreState,
	instance: Instance<any>,
	affected: Set<Instance<any>>,
	reconciles: Set<Instance<any>>,
) {
	if (affected.has(instance)) return
	affected.add(instance)
	countOperation(state, 'invalidations', instance.symbol)
	if (instance.mountCount > 0) {
		if (instance.symbol.type === 'derived') reconciles.add(instance)
		queueEffect(state, instance)
	}
	yield* consumers(instance)
}

/**
 * Takes the changed primitives from `changes`, reconciles the mounted derived
 * instances they reach, then delivers to a snapshot of subscription
 * registrations taken before that evaluation. A registration removed or
 * replaced before its turn is skipped; one created during evaluation or
 * delivery (including a re-subscription by the same callback) waits for a
 * later notification.
 */
function propagateChanges(state: StoreState, changes: Set<Instance<any>>) {
	const affected = new Set<Instance<any>>()
	const reconciles = new Set<Instance<any>>()
	for (const root of changes) collect(state, root, affected, reconciles)
	changes.clear()
	const deliveries: Delivery[] = []
	for (const instance of affected) {
		const { subscriptions } = instance
		if (subscriptions)
			deliveries.push({ instance, registrations: [...subscriptions] })
	}
	for (const instance of reconciles) reconcile(state, instance, reconciles)
	for (const { instance, registrations } of deliveries) {
		invariant(instance.subscriptions)
		let changed: boolean | undefined
		for (const [callback, registration] of registrations) {
			if (instance.subscriptions.get(callback) !== registration) continue
			changed ??= advanceBaseline(state, instance)
			if (!changed) break
			countOperation(state, 'notifications', instance.symbol)
			callback()
		}
	}
}

function advanceBaseline(state: StoreState, instance: Instance<any>) {
	const value = peekInstance(state, instance)
	if (Object.is(value, instance.baseline)) return false
	instance.baseline = value
	return true
}

function mounting(
	state: StoreState,
	owner: Instance<any>,
	lifecycle: MountLifecycle,
) {
	let calling = true
	const mountEffect: MountEffect = (effect) => {
		invariant(
			calling && lifecycle.active,
			'mountEffect must be called synchronously during its owner body',
		)
		const child = getEffectInstance(state, effect)
		assertOwnershipEdge(owner, child)
		lifecycle.children.push(child)
		addOwner(child, owner)
		retain(state, child)
	}
	return {
		mountEffect,
		done: () => {
			calling = false
		},
	}
}

function mount<S>(state: StoreState, instance: Instance<S>) {
	if (instance.mountCount === 0 || instance.mountLifecycle) return
	const lifecycle: MountLifecycle = { children: [], active: true }
	instance.mountLifecycle = lifecycle
	invariant(instance.symbol.type !== 'effect')
	const scope = mounting(state, instance, lifecycle)
	const cleanup = instance.symbol.onMount?.(
		state.read,
		state.write,
		scope.mountEffect,
	)
	scope.done()
	if (cleanup) {
		if (instance.mountLifecycle === lifecycle) lifecycle.cleanup = cleanup
		else callCleanup(state, instance, cleanup)
	}
}

function runEffect(
	state: StoreState,
	instance: Instance<any>,
	mounts: Set<Instance<any>>,
) {
	invariant(instance.symbol.type === 'effect')
	const previous = instance.effectLifecycle
	if (previous) {
		const cleanup = previous.cleanup
		previous.cleanup = undefined
		callCleanup(state, instance, cleanup)
		releaseChildren(state, instance, previous)
		if (
			instance.effectLifecycle !== previous ||
			instance.mountCount === 0 ||
			isOrphaned(instance)
		)
			return
		previous.active = false
	}
	const lifecycle: EffectLifecycle = {
		children: [],
		active: true,
		observed: new Map(),
	}
	instance.effectLifecycle = lifecycle
	countOperation(state, 'effects', instance.symbol)
	resetDependencies(instance)
	const read: Read = ((symbol, key) => {
		const dep = getInstance(state, symbol, key)
		assertOwnershipEdge(instance, dep)
		peekInstance(state, dep)
		if (lifecycle.active) {
			if (!hasMountedDependency(instance, dep)) link(state, instance, dep)
			settle(state, mounts, false)
		}
		const value = peekInstance(state, dep)
		if (lifecycle.active) {
			recordDependency(instance, dep, dep.version)
			lifecycle.observed.set(dep, value)
		}
		return value
	}) as Read
	associateUntrackedRead(read, state.read)
	const scope = mounting(state, instance, lifecycle)
	const cleanup = instance.symbol.body(read, state.write, scope.mountEffect)
	scope.done()
	if (cleanup) {
		if (instance.effectLifecycle === lifecycle) lifecycle.cleanup = cleanup
		else callCleanup(state, instance, cleanup)
	}
	if (instance.effectLifecycle === lifecycle) syncMountedDeps(state, instance)
}

export function flush(state: StoreState) {
	const { tasks } = state
	invariant(tasks, 'unexpected call to flush')
	const { mounts, changes, effects, pendingFamilyEvictions } = tasks
	state.tasks = undefined
	state.phase.mounts = mounts
	state.phase.effects = effects
	state.phase.familyEvictions = pendingFamilyEvictions
	// Stryker disable next-line ArrayDeclaration: a seeded string fails isPendingTeardown, so it only makes settle run one extra drainTeardowns that tears down nothing
	state.phase.teardowns = []
	state.phase.droppedEdges = []
	propagateChanges(state, changes)
	settle(state, mounts, true)
	for (const instance of effects) {
		effects.delete(instance)
		if (
			instance.mountCount > 0 &&
			!isOrphaned(instance) &&
			needsEffectRun(state, instance)
		) {
			state.phase.runningEffect = instance
			runEffect(state, instance, mounts)
			state.phase.runningEffect = undefined
		}
		settle(state, mounts, true)
	}
	state.phase.effects = undefined
	state.phase.teardowns = undefined
	state.phase.droppedEdges = undefined
	state.phase.mounts = undefined
	scheduleEvictions(state, pendingFamilyEvictions)
	recycleTasks(state, tasks)
	resolveSettled(state)
}

/**
 * Whether the effect has not run yet or a value it observed changed. Every
 * observed dependency is read, even after a change is found.
 */
function needsEffectRun(state: StoreState, instance: Instance<any>) {
	const lifecycle = instance.effectLifecycle
	let changed = !lifecycle
	if (lifecycle)
		for (const [dep, value] of lifecycle.observed)
			if (!Object.is(peekInstance(state, dep), value)) changed = true
	return changed
}

type MountWalk = {
	visited: Set<Instance<any>>
	visiting: Set<Instance<any>>
	revision: number
}

function* walkMount(
	state: StoreState,
	mounts: Set<Instance<any>>,
	walk: MountWalk,
	node: Instance<any>,
): Generator<Instance<any>, boolean, boolean> {
	state.mountWalks++
	syncWalkRevision(state, walk)
	if (isWalked(walk, node)) return false
	walk.visiting.add(node)
	if (skipsMount(node)) {
		mounts.delete(node)
		walk.visiting.delete(node)
		return false
	}
	let dependencyRequestedRewalk = false
	while (true) {
		peekInstance(state, node)
		let rewalk = false
		for (const dep of dependencies(node)) {
			if (yield dep) {
				rewalk = true
				break
			}
		}
		if (!rewalk) break
		dependencyRequestedRewalk = true
		if (node.mountCount === 0) break
	}
	mounts.delete(node)
	const before = state.mountRevision
	if (!node.mountLifecycle) mountAndPropagate(state, node)
	walk.visiting.delete(node)
	if (before !== state.mountRevision) return true
	walk.visited.add(node)
	return dependencyRequestedRewalk
}

function syncWalkRevision(state: StoreState, walk: MountWalk) {
	if (walk.revision === state.mountRevision) return
	walk.visited.clear()
	walk.visiting.clear()
	walk.revision = state.mountRevision
}

function isWalked(walk: MountWalk, node: Instance<any>) {
	return walk.visited.has(node) || walk.visiting.has(node)
}

function skipsMount(node: Instance<any>) {
	return node.mountCount === 0 || node.symbol.type === 'effect'
}

function mountAndPropagate(state: StoreState, node: Instance<any>) {
	const changes = new Set<Instance<any>>()
	state.phase.changes = changes
	mount(state, node)
	state.phase.changes = undefined
	propagateChanges(state, changes)
}

/**
 * Mounts retained dependencies before their consumers, including dependencies
 * below already-mounted nodes. Completed walks are shared until a write or
 * retention change invalidates them. A later root can still unlink and clean up
 * a dependency mounted earlier in the same flush. The changes an `onMount`
 * makes are propagated as soon as it returns, which reconciles the mounted
 * instances they reach before the walk resumes. The walk still reads each node
 * before its dependencies, since a write made by a subscriber or an effect
 * leaves the mounted derived instances it reaches stale until the next flush,
 * and recomputing one can change its dependencies. A change can also release
 * the node being walked, which ends its walk.
 */
function settleMount(state: StoreState, mounts: Set<Instance<any>>) {
	if (mounts.size === 0) return
	const walk: MountWalk = {
		visited: new Set(),
		visiting: new Set(),
		revision: state.mountRevision,
	}
	for (const instance of mounts) {
		const stack = [walkMount(state, mounts, walk, instance)]
		let rewalk = false
		for (let top = stack.at(-1); top; top = stack.at(-1)) {
			const next = top.next(rewalk)
			if (next.done) {
				stack.pop()
				rewalk = next.value
			} else {
				stack.push(walkMount(state, mounts, walk, next.value))
				rewalk = false
			}
		}
	}
}

function reconcile(
	state: StoreState,
	instance: Instance<any>,
	reconciles: Set<Instance<any>>,
) {
	const stack = [reconcileInstance(state, instance, reconciles)]
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const next = top.next()
		if (next.done) stack.pop()
		else stack.push(reconcileInstance(state, next.value, reconciles))
	}
}

function* reconcileInstance(
	state: StoreState,
	instance: Instance<any>,
	reconciles: Set<Instance<any>>,
) {
	if (!reconciles.delete(instance)) return
	yield* Array.from(consumers(instance))
	if (instance.mountCount === 0) return
	peekInstance(state, instance)
	syncMountedDeps(state, instance)
}

/**
 * Mounts until idle. With `runTeardowns`, it also runs the teardowns that
 * `release` deferred, once no effect is queued. An effect body passes false,
 * since it may still read the released instances again.
 */
function settle(
	state: StoreState,
	mounts: Set<Instance<any>>,
	runTeardowns: boolean,
) {
	const { teardowns, effects } = state.phase
	invariant(teardowns)
	invariant(effects)
	while (true) {
		settleMount(state, mounts)
		if (mounts.size > 0) continue
		if (!runTeardowns || effects.size > 0 || teardowns.length === 0) break
		drainTeardowns(state)
	}
}

function scheduleEvictions(
	state: StoreState,
	pendingFamilyEvictions: Set<Instance<any>>,
) {
	for (const instance of pendingFamilyEvictions) {
		pendingFamilyEvictions.delete(instance)
		if (instance.mountCount > 0) continue
		const { familyEntry } = instance
		invariant(familyEntry)
		const { retention } = familyEntry
		switch (retention.type) {
			case 'immediate':
				evict(state, instance)
				break
			case 'timed':
				invariant(instance.familyRemovalTimeout === undefined)
				instance.familyRemovalTimeout = setTimeout(() => {
					instance.familyRemovalTimeout = undefined
					invariant(instance.mountCount === 0)
					evict(state, instance)
				}, retention.ms)
				break
			default:
				exhaustive(retention)
		}
	}
	state.phase.familyEvictions = undefined
}
