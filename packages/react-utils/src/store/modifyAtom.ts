import { isFunction } from '../functions'
import {
	derivedAtom,
	type AtomOptions,
	type AtomSymbol,
	type Read,
	type Write,
} from './store'

/**
 * Creates a derived atom from a getter and a setter sharing the same value
 * type. Writes accept either a value or a function of the current value.
 * The getter, setter, and functional updates follow the purity contract of
 * {@link derivedAtom}.
 */
export function modifyAtom<Value>(
	getter: (read: Read) => Value,
	setter: (read: Read, write: Write, value: Value) => void,
	opts?: AtomOptions<NoInfer<Value>>,
): AtomSymbol<Value, [Value | ((value: Value) => Value)]> {
	return derivedAtom(
		getter,
		(read, write, update: Value | ((value: Value) => Value)) =>
			setter(read, write, isFunction(update) ? update(getter(read)) : update),
		opts,
	)
}
