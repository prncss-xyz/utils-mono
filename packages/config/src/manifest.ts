/**
 * The part of this package's manifest read at load time: `oxlintJsPlugins`
 * maps each JS plugin alias to the package that provides it.
 */
export type ConfigManifest = {
	oxlintJsPlugins?: Record<string, string>
}
