import {
	exhaustive,
	fromInit,
	isFunction,
	isoAssert,
	isReset,
} from '../../functions'
import { noread, type AtomFamily, type AtomSymbol } from '../atoms'
import { invalidate } from './engine'
import { getInstance } from './registry'
import {
	type StoreState,
	cancelEviction,
	publishChange,
	queueChange,
} from './state'
import { type Instance } from './types'

export function sendInstance<S>(
	state: StoreState,
	instance: Instance<S>,
	args: readonly unknown[],
) {
	const { symbol } = instance
	isoAssert(symbol.type !== 'effect', 'effect atoms have no value')
	if (symbol.getter !== noread) cancelEviction(state, instance)
	switch (symbol.type) {
		case 'primitive': {
			const event = args[0]
			const next = isFunction(event)
				? event(instance.value)
				: isReset(event)
					? fromInit(symbol.getter)
					: event
			if (Object.is(next, instance.value)) return
			instance.value = next
			publishChange(state, instance)
			invalidate(instance)
			queueChange(state, instance)
			return
		}
		case 'derived': {
			symbol.setter(state.read, state.write, ...args)
			return
		}
		default:
			return exhaustive(symbol)
	}
}

export function dispatch(
	state: StoreState,
	symbol: AtomFamily<any, any, any> | AtomSymbol<any, any>,
	rest: readonly unknown[],
) {
	const key = rest[0]
	const args = symbol.type === 'family' ? rest.slice(1) : rest
	sendInstance(state, getInstance(state, symbol, key), args)
}
