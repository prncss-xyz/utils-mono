type IntlNamespace = typeof Intl
type IntlOptions<N extends keyof IntlNamespace> = IntlNamespace[N] extends new (
	a: any,
	o: infer R,
) => any
	? R
	: never
type IntlInstance<N extends keyof IntlNamespace> =
	IntlNamespace[N] extends new (a: any, o: any) => infer R ? R : never
type Method<N extends keyof IntlNamespace> = keyof IntlInstance<N>
type IntlMethodType<N extends keyof IntlNamespace, M extends PropertyKey> =
	IntlInstance<N> extends Record<M, infer R> ? R : never

export function intl<N extends keyof IntlNamespace, M extends Method<N>>(
	name: N,
	opts: IntlOptions<N>,
	method: M,
) {
	return function (locale: string): IntlMethodType<N, M> {
		const o = new (Intl as any)[name](locale, opts)
		return o[method].bind(o)
	}
}

export function plural(opts?: Intl.PluralRulesOptions) {
	return function (locale: string) {
		return function <T>(
			n: number,
			choices: Partial<
				Record<Intl.LDMLPluralRule | `=${number}` | '=NaN', T>
			> & {
				other: unknown
			},
		): T {
			const rules = new Intl.PluralRules(locale, opts)
			return (
				choices[`=${n}`] ?? choices[rules.select(n)] ?? (choices.other as T)
			)
		}
	}
}

type GenCtx<Ctx extends object> = {
	[K in keyof Ctx]: (locale: string) => Ctx[K]
}

export function createMessageCtx<Ctx extends object>(genCtx: GenCtx<Ctx>) {
	return function (locale: string): Ctx {
		const res: any = {}
		for (const [k, v] of Object.entries<any>(genCtx)) res[k] = v(locale)
		return res
	}
}
