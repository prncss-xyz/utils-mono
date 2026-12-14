import { invariant } from '../functions'
import type { ResolvedAtom } from './atoms'

const snapshots = new WeakMap<ResolvedAtom<any, any>, () => any>()

export function associateSnapshot<S>(
	handle: ResolvedAtom<S, any>,
	snapshot: () => S,
) {
	snapshots.set(handle, snapshot)
}

export function snapshotOf<S>(handle: ResolvedAtom<S, any>): () => S {
	const snapshot = snapshots.get(handle)
	invariant(snapshot, 'the handle was not resolved by a store')
	return snapshot
}
