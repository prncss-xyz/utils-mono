import fs from 'node:fs'
import path from 'node:path'

import type { Plugin } from 'vite'

import { prependWebfonts } from './prependWebfonts'

const fontExtensions = ['.woff2', '.woff', '.ttf']

/**
 * Prepends the `webfonts.css` asset (emitted by `vite-plugin-webfont-dl`) to every other CSS asset and drops it from the bundle.
 * When writing to a `public` directory, copies font files from the sibling `server/assets` directory into `public/assets`.
 */
export default function injectWebfontToCss(): Plugin {
	return {
		name: 'inject-webfont-to-css',
		enforce: 'post',
		generateBundle(_options, bundle) {
			prependWebfonts(bundle)
		},
		writeBundle(options) {
			if (!options.dir?.includes('public')) return
			const serverAssetsDir = path.resolve(options.dir, '../server/assets')
			const publicAssetsDir = path.resolve(options.dir, 'assets')
			if (!fs.existsSync(serverAssetsDir)) return
			for (const file of fs.readdirSync(serverAssetsDir)) {
				if (!fontExtensions.some((ext) => file.endsWith(ext))) continue
				fs.mkdirSync(publicAssetsDir, { recursive: true })
				fs.copyFileSync(
					path.resolve(serverAssetsDir, file),
					path.resolve(publicAssetsDir, file),
				)
			}
		},
	}
}
