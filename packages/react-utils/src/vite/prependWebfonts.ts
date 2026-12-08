type Output =
	| {
			type: 'asset'
			fileName: string
			names: string[]
			source: string | Uint8Array
	  }
	| { type: 'chunk'; fileName: string }

/**
 * Prepends the `webfonts.css` asset to every other CSS asset of `bundle` and
 * removes it from `bundle`.
 */
export function prependWebfonts(bundle: Record<string, Output>) {
	const webfonts = Object.values(bundle).find(
		(output) =>
			output.type === 'asset' && output.names.includes('webfonts.css'),
	)
	if (webfonts?.type !== 'asset') return
	for (const output of Object.values(bundle)) {
		if (
			output.type === 'asset' &&
			output !== webfonts &&
			output.fileName.endsWith('.css')
		) {
			output.source = `${webfonts.source}\n${output.source}`
		}
	}
	delete bundle[webfonts.fileName]
}
