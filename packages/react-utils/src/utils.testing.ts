import { invariant } from './functions'

export function flushMicrotask() {
	return Promise.resolve()
}

/** Returns `value`, throwing when it is `undefined` or `null`. */
export function defined<T>(value: T): NonNullable<T> {
	invariant(value != null)
	return value
}
