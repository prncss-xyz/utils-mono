/**
 * A static StyleX style object: CSS property names mapped to literal values.
 */
export type StyleObject = Readonly<Record<string, string | number>>

/**
 * A prop whose values are the keys of a `defineVars` token export. Each value
 * sets every listed CSS property to the matching token.
 *
 * Keys that are canonical non-negative integers are typed as numbers, the
 * others as strings.
 */
type TokenProp = {
	readonly type: 'token'
	/** Path of the token module, relative to the config file. */
	readonly file: string
	/** Name of the `export const <name> = defineVars({ ... })` declaration. */
	readonly export: string
	/** CSS properties set to the selected token. */
	readonly properties: readonly [string, ...string[]]
}

/**
 * A prop whose values are the declared names, each applying its style object.
 *
 * Names that are canonical non-negative integers are typed as numbers, the
 * others as strings.
 */
type EnumProp = {
	readonly type: 'enum'
	readonly values: Readonly<Record<string, StyleObject>>
}

/**
 * A boolean prop applying its style object when `true`.
 */
type FlagProp = {
	readonly type: 'flag'
	readonly style: StyleObject
}

export type BoxPropConfig = TokenProp | EnumProp | FlagProp

/**
 * A Box config: the input of the Box generator.
 */
export type BoxConfig = {
	/** Path of the generated `.tsx` file, relative to the config file. */
	readonly output: string
	/**
	 * Box props keyed by their public name. Their order is the precedence
	 * order: among props setting the same CSS property, the later one wins.
	 * The `style` prop always wins.
	 */
	readonly props: Readonly<Record<string, BoxPropConfig>>
}

/**
 * Types a Box config, to be default-exported from the config module.
 */
export function defineBoxConfig(config: BoxConfig) {
	return config
}
