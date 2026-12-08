import type { KnipConfig } from 'knip'

export default {
	workspaces: {
		'.': {
			entry: ['oxfmt.config.ts!'],
		},
		'apps/web': {
			entry: ['index.html!'],
			project: ['src/**/*.{ts,tsx,css}!'],
		},
		'packages/config': {
			entry: [
				'src/oxfmt.ts!',
				'src/oxlint/{core,max-file-length,react,stylex}.ts!',
				'scripts/**!',
			],
		},
		'packages/react-utils': {
			entry: [
				'src/index.ts!',
				'src/images/index.ts!',
				'src/markdown/index.ts!',
				'src/reset.css!',
				'src/vite/inject-webfont-to-css.ts!',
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
	ignoreBinaries: ['typos'],
	ignoreDependencies: ['@commitlint/cli'],
} satisfies KnipConfig
