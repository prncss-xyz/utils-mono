import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import viteReact from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vite-plus'

import { invariantPlugin } from '../config/src/vite/invariant.ts'
import { unitTestConfig } from './unit.testing'

function react() {
	return viteReact({
		compiler: true,
		exclude: [/\/node_modules\//, /\.d\.ts$/],
	})
}

const systemChromium = '/usr/bin/chromium'

function hasRuntimeGlibc() {
	const report = process.report?.getReport()
	const header = report && 'header' in report ? report.header : undefined

	return Boolean(
		header &&
		typeof header === 'object' &&
		'glibcVersionRuntime' in header &&
		header.glibcVersionRuntime,
	)
}

export const canRunBrowserTests =
	process.platform !== 'linux' ||
	hasRuntimeGlibc() ||
	existsSync(systemChromium)

export const storybookTestProject = {
	root: fileURLToPath(new URL('.', import.meta.url)),
	plugins: [
		storybookTest({
			configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
			storybookScript: `pnpm --dir ${fileURLToPath(new URL('.', import.meta.url))} storybook --no-open`,
		}),
	],
	test: {
		name: 'storybook',
		browser: {
			enabled: true,
			headless: true,
			instances: [{ browser: 'chromium' as const }],
			provider: playwright({
				launchOptions: {
					executablePath: existsSync(systemChromium)
						? systemChromium
						: undefined,
				},
			}),
		},
	},
}

export default defineConfig({
	plugins: [react()],
	pack: {
		entry: ['src/index.ts', 'src/node.ts', 'src/vite.ts'],
		plugins: [
			invariantPlugin({ packages: ['@prncss-xyz/react-utils'] }),
			react(),
		],
		css: { inject: true, splitting: true },
		copy: ['src/reset.css'],
		unbundle: true,
		checks: {
			moduleLevelDirective: false,
		},
		dts: {
			generator: 'tsgo',
		},
		exports: {
			customExports: { './reset.css': './dist/reset.css' },
		},
	},
	run: {
		tasks: {
			'vp:tsc': 'tsc --noEmit && tsc --noEmit -p tsconfig.bench.json',
		},
	},
	test: {
		projects: [
			{
				test: unitTestConfig,
			},
			{
				test: {
					name: 'types',
					include: [],
					typecheck: { enabled: true, include: ['src/**/*.test-d.ts'] },
				},
			},
			...(canRunBrowserTests
				? [{ extends: true, ...storybookTestProject }]
				: []),
		],
	},
})
