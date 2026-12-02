import { defineConfig } from 'vite-plus'

export default defineConfig({
	pack: {
		entry: {
			oxfmt: 'src/oxfmt.ts',
			oxlint: 'src/oxlint.ts',
		},
		dts: {
			generator: 'tsgo',
		},
		exports: true,
	},
})
