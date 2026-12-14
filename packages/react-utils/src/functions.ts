export function noop(..._args: unknown[]): void {}

export function toggle(value: boolean) {
	return !value
}

export function apply<P, Q>(cb: (p: P) => Q, p: P) {
	return cb(p)
}

export function id<T>(t: T) {
	return t
}

export function exhaustive(n: never): never {
	throw new Error(`unexpected value ${n}`)
}

const invariantPrefix = 'Invariant failed'

/**
 * Throws `Invariant failed: <message>` when `condition` is falsy, and narrows
 * `condition` otherwise. A function message is only called on failure.
 *
 * Messages are kept in every build. To drop them from production builds, add
 * `invariantPlugin` from `@prncss-xyz/config/vite/invariant` to the build of
 * the package that calls `invariant`: it wraps each message in an
 * `import.meta.env.PROD` guard that the consuming Vite build removes.
 */
export function invariant(
	condition: unknown,
	message?: string | (() => string),
): asserts condition {
	if (condition) return
	const provided = typeof message === 'function' ? message() : message
	throw new Error(
		provided ? `${invariantPrefix}: ${provided}` : invariantPrefix,
	)
}

export function cached<K, V, Args extends any[]>(
	fn: (k: K, ...args: Args) => V,
) {
	const cache = new Map<K, V>()
	return (k: K, ...args: Args) => {
		if (!cache.has(k)) cache.set(k, fn(k, ...args))
		return cache.get(k) as V
	}
}

export function merge<P extends object>(p: P, q: Partial<P>): P {
	let res: P | undefined = undefined
	for (const k in q) {
		if (res) (res as any)[k] = q[k]
		else if (p[k] !== q[k]) res = { ...p, [k]: q[k] }
	}
	return res ?? p
}

export type AnyFunction = (...args: any[]) => any
export function isFunction(u: unknown): u is AnyFunction {
	return typeof u === 'function'
}

export type Init<T, Args extends any[] = []> = T | ((...args: Args) => T)
export function fromInit<T, Args extends any[] = []>(
	init: Init<T, Args>,
	...args: Args
): T {
	return isFunction(init) ? init(...args) : init
}

type Modify<T> = (last: T) => T

type SetState<T> = T | Modify<T>

export const RESET: unique symbol = Symbol(
	import.meta.env?.MODE !== 'production' ? 'RESET' : '',
)
export type Reset = typeof RESET

export function isReset(value: unknown): value is Reset {
	return value === RESET
}

export type SetStateWithReset<T> = SetState<T> | Reset
