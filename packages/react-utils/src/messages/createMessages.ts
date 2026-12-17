import { type AnyFunction, cached, fromInit, id, type Init } from '../functions'
import type { Prettify } from '../tags/types'

/**
 * Configures message creation for a single locale.
 *
 * `dump` is required so that every call site decides explicitly how messages
 * behave under test. Pass a condition that detects the testing environment:
 * `dumper()` when testing, `undefined` otherwise. With a dumper, messages
 * resolve to a serialization of their locale, key and arguments instead of
 * their text, which uncouples tests from message wording.
 *
 * @example
 * configSingle('en', import.meta.env.MODE === 'test' ? dumper() : undefined)
 */
export function configSingle<Locale extends string>(
	locale: Locale,
	dump: Dumper | undefined,
) {
	const d = dump ? dump(locale) : id
	return <Ctx extends object, O extends AnyMessages<Ctx>>(
		ctx: Init<Ctx, [Locale]>,
		conf: O,
	) => d(coreLocale(fromInit(ctx, locale), conf))
}

type AnyMessages<Ctx> = Record<
	PropertyKey,
	string | ((ctx: Ctx, ...args: never[]) => unknown)
>

/**
 * Configures message creation for several locales.
 *
 * `dump` is required so that every call site decides explicitly how messages
 * behave under test. Pass a condition that detects the testing environment:
 * `dumper()` when testing, `undefined` otherwise. With a dumper, messages
 * resolve to a serialization of their locale, key and arguments instead of
 * their text, which uncouples tests from message wording.
 *
 * @example
 * configMulti(['en', 'fr'], import.meta.env.MODE === 'test' ? dumper() : undefined)
 */
export function configMulti<Locale extends string>(
	_locales: Locale[],
	dump: Dumper | undefined,
) {
	return <Ctx extends object, K extends string, O extends AnyMessages<Ctx>>(
		genCtx: (locale: Locale) => Ctx,
		conf: Record<Locale, O & Record<K, unknown>>,
	) =>
		cached((locale: Locale) => {
			const d = dump ? dump(locale) : id
			return d(coreLocale(genCtx(locale), conf[locale]))
		})
}

type MessageMembers<Ctx extends object, O extends AnyMessages<Ctx>> = {
	[K in keyof O]: O[K] extends AnyFunction
		? O[K] extends (ctx: Ctx, ...args: infer Args) => infer R
			? (...args: Args) => R
			: never
		: O[K]
}

function coreLocale<Ctx extends object, O extends AnyMessages<Ctx>>(
	ctx: Ctx,
	conf: O,
): Prettify<MessageMembers<Ctx, O> & Ctx> {
	return new Proxy({} as any, {
		get(_, k: string) {
			if (k in conf) {
				const m = (conf as any)[k]
				if (typeof m === 'function') return (...args: any[]) => m(ctx, ...args)
				return m
			}
			return (ctx as any)[k]
		},
	})
}

function defaultDump(...args: unknown[]) {
	return JSON.stringify(args)
}

/**
 * Replaces the messages of a locale with test doubles. `dumper()` builds one.
 */
export type Dumper = (locale: string) => <O>(conf: O) => O

export function dumper(dump: (...args: unknown[]) => string = defaultDump) {
	return function (locale: string) {
		return function <O>(conf: O): O {
			return new Proxy({} as any, {
				get(_, k: string) {
					const m = (conf as any)[k]
					if (typeof m === 'function')
						return (...args: any[]) => dump(locale, k, ...args)
					return dump(locale, k)
				},
			})
		}
	}
}
