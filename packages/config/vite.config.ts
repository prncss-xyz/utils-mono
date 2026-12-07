import { defineConfig } from 'vite-plus'

export default defineConfig({
	pack: {
		entry: {
			oxfmt: 'src/oxfmt.ts',
			'oxlint/core': 'src/oxlint/core.ts',
			'oxlint/max-file-length': 'src/oxlint/max-file-length.ts',
			'oxlint/react': 'src/oxlint/react.ts',
			'oxlint/stylex': 'src/oxlint/stylex.ts',
			'vite/inject-webfont-to-css': 'src/vite/inject-webfont-to-css.ts',
		},
		dts: {
			generator: 'tsgo',
		},
		exports: true,
	},
})
