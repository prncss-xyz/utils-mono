import { defineConfig } from 'vite-plus'

export default defineConfig({
	pack: {
		entry: {
			box: 'src/box/config.ts',
			'box/cli': 'src/box/cli.ts',
			'coach/check': 'src/coach/check.ts',
			oxfmt: 'src/oxfmt.ts',
			'oxlint/core': 'src/oxlint/core.ts',
			'oxlint/max-file-length': 'src/oxlint/max-file-length.ts',
			'oxlint/react': 'src/oxlint/react.ts',
			'oxlint/stylex': 'src/oxlint/stylex.ts',
			'vite/invariant': 'src/vite/invariant.ts',
		},
		copy: [{ from: 'src/coach/coaching', to: 'dist/coach' }],
		dts: {
			generator: 'tsgo',
		},
		exports: {
			exclude: ['box/cli', 'coach/check'],
			bin: {
				coach: './src/coach/check.ts',
				'gen-box': './src/box/cli.ts',
			},
		},
	},
})
