import {
	type AtomFamily,
	type AtomSymbol,
	type Hydrate,
	type Read,
	type Resolve,
	type Subscribe,
	type Store,
	type ResolvedAtom,
	type Write,
} from '../atoms'
import { associateSnapshot } from '../snapshot'
import { peekInstance, retain, release } from './engine'
import { flush } from './flush'
import { getInstance, getEffectInstance } from './registry'
import {
	type StoreState,
	assertOutsideGetter,
	createState,
	whenSettled,
} from './state'
import { type Instance } from './types'
import { sendInstance, dispatch } from './write'

export function createRuntime(hydrate: Hydrate = []): {
	store: Store
	state: StoreState
} {
	const state: StoreState = createState({
		read: ((symbol, key) => {
			assertOutsideGetter(state)
			return peekInstance(state, getInstance(state, symbol, key))
		}) as Read,
		write: ((
			symbol: AtomFamily<any, any, any> | AtomSymbol<any, any>,
			...rest: unknown[]
		) => {
			assertOutsideGetter(state)
			dispatch(state, symbol, rest)
		}) as Write,
		scheduleFlush: () => queueMicrotask(() => flush(state)),
	})
	for (const [symbol, ...rest] of hydrate)
		dispatch(
			state,
			symbol as AtomSymbol<any, any> | AtomFamily<any, any, any>,
			rest,
		)
	if (state.tasks) flush(state)
	state.hydrating = false
	const store: Store = {
		mountEffect: (effect) => {
			assertOutsideGetter(state)
			const instance = getEffectInstance(state, effect)
			retain(state, instance)
			let active = true
			return () => {
				if (!active) return
				active = false
				release(state, instance)
			}
		},
		peek: state.read,
		send: state.write,
		resolve: ((symbol, key) => resolve(state, symbol, key)) as Resolve,
		subscribe: ((
			symbol: AtomFamily<any, any, any> | AtomSymbol<any, any>,
			...rest: unknown[]
		) => subscribe(state, symbol, rest)) as Subscribe,
		settled: () => {
			assertOutsideGetter(state)
			return whenSettled(state)
		},
	}
	return { store, state }
}

/**
 * Every subscription reads the instance after retaining it, so a stale instance
 * that was already mounted links its current dependencies at once. The first
 * subscription keeps that read as the notification baseline.
 */
function subscribeInstance<S>(
	state: StoreState,
	instance: Instance<S>,
	notify: () => void,
) {
	assertOutsideGetter(state)
	const subscriptions = (instance.subscriptions ??= new Map())
	const unobserved = subscriptions.size === 0
	let registration = subscriptions.get(notify)
	if (!registration) {
		registration = { references: 0 }
		subscriptions.set(notify, registration)
	}
	registration.references++
	retain(state, instance)
	const value = peekInstance(state, instance)
	if (unobserved) instance.baseline = value
	let active = true
	return () => {
		if (!active) return
		active = false
		if (--registration.references === 0) subscriptions.delete(notify)
		release(state, instance)
	}
}

function resolve<S, Key, Args extends unknown[]>(
	state: StoreState,
	symbol: AtomFamily<S, Key, Args> | AtomSymbol<S, Args>,
	key?: Key,
): ResolvedAtom<S, Args> {
	const instance = getInstance(state, symbol, key)
	if (instance.handle) return instance.handle
	const current =
		symbol.type !== 'family' || symbol.retention.type === 'transient'
			? () => instance
			: () => getInstance(state, symbol, key)
	instance.handle = {
		peek: () => {
			assertOutsideGetter(state)
			return peekInstance(state, current())
		},
		send: (...args) => {
			assertOutsideGetter(state)
			sendInstance(state, current(), args)
		},
		subscribe: (notify) => subscribeInstance(state, current(), notify),
	}
	associateSnapshot(instance.handle, () => snapshot(state, current()))
	return instance.handle
}

function snapshot<S>(state: StoreState, instance: Instance<S>): S {
	return instance.subscriptions?.size
		? instance.baseline
		: peekInstance(state, instance)
}

function subscribe<S, Key, Args extends unknown[]>(
	state: StoreState,
	symbol: AtomFamily<S, Key, Args> | AtomSymbol<S, Args>,
	rest: readonly unknown[],
): () => void {
	const notify = rest.at(-1) as () => void
	const key = (rest.length > 1 ? rest[0] : undefined) as Key
	return subscribeInstance(state, getInstance(state, symbol, key), notify)
}
