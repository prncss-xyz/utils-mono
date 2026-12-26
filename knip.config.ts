import type { KnipConfig } from 'knip'

export default {
	workspaces: {
		'.': {
			entry: ['oxfmt.config.ts!'],
			ignoreDependencies: ['@stylexjs/eslint-plugin'],
		},
		'apps/web': {
			entry: ['index.html!'],
			project: ['src/**/*.{ts,tsx,css}!'],
		},
		'packages/config': {
			entry: [
				'src/box/{config,cli}.ts!',
				'src/coach/check.ts!',
				'src/oxfmt.ts!',
				'src/oxlint/{core,max-file-length,react,stylex}.ts!',
				'src/vite/invariant.ts!',
				'scripts/**!',
				'src/box/fixtures/*',
			],
		},
		'packages/react-utils': {
			entry: [
				'src/index.ts!',
				'src/node.ts!',
				'src/vite.ts!',
				'src/reset.css!',
				'stryker.vitest.config.ts!',
				'stryker.setup.testing.ts!',
				'scripts/**!',
			],
			project: [
				'**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx,mdx,css}!',
				'!**/*.testing.ts!',
			],
		},
	},
	compilers: {
		css: (text: string) => [...text.matchAll(/(?<=@)import[^;]+/g)].join('\n'),
	},
	ignoreBinaries: ['typos', 'vp'],
	ignoreDependencies: ['@commitlint/cli', 'jscpd', 'tsrs'],
} satisfies KnipConfig
