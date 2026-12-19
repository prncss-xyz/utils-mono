import { defineConfig } from 'vite-plus'

import fmt from './oxfmt.config'
import lint from './oxlint.config'
import { unitTestConfig } from './packages/react-utils/unit.testing'
import {
	canRunBrowserTests,
	storybookTestProject,
} from './packages/react-utils/vite.config'

export default defineConfig({
	staged: {
		'*': [
			'node packages/config/src/coach/check.ts',
			'vp fmt --write --no-error-on-unmatched-pattern',
		],
	},
	fmt,
	lint,
	run: {
		tasks: {
			verify: {
				command: 'vp run lint && vp run verify:checks',
			},
			'verify:checks': {
				command: 'true',
				dependsOn: [
					'check',
					'sherif',
					'tsc',
					'vp:test:changed',
					'build',
					'smoke',
				],
			},
			ci: {
				command: 'vp run check && vp run lint && vp run ci:checks',
			},
			'ci:checks': {
				command: 'true',
				dependsOn: ['sherif', 'typos', 'tsc', 'vp:test', 'build', 'smoke'],
			},
			smoke: {
				command: 'node --test packages/config/scripts/smoke.ts',
				dependsOn: ['build'],
			},
			'vp:test': {
				command: 'vp test',
				cache: {
					input: [{ auto: true }, '!node_modules/.cache/storybook/**'],
					output: [{ auto: true }, '!node_modules/.cache/storybook/**'],
				},
			},
			'vp:test:changed': {
				command: 'vp test --changed',
				cache: {
					input: [{ auto: true }, '!node_modules/.cache/storybook/**'],
					output: [{ auto: true }, '!node_modules/.cache/storybook/**'],
				},
			},
		},
	},
	test: {
		projects: [
			{
				test: {
					name: 'web-unit',
					environment: 'node',
					include: ['apps/web/**/*.test.ts'],
				},
			},
			{
				test: {
					name: 'config-unit',
					environment: 'node',
					include: ['packages/config/**/*.test.ts'],
				},
			},
			{
				test: {
					...unitTestConfig,
					include: ['packages/react-utils/**/*.test.ts'],
				},
			},
			{
				test: {
					name: 'types',
					include: [],
					typecheck: {
						enabled: true,
						include: ['packages/react-utils/**/*.test-d.ts'],
						tsconfig: './packages/react-utils/tsconfig.json',
					},
				},
			},
			...(canRunBrowserTests
				? [
						{
							extends: './packages/react-utils/vite.config.ts',
							...storybookTestProject,
							test: { ...storybookTestProject.test, maxWorkers: 2 },
						},
					]
				: []),
		],
		coverage: {
			provider: 'v8',
			reporter: ['text', 'json'],
		},
		globals: true,
		passWithNoTests: true,
		maxWorkers: 2,
		pool: 'forks',
	},
})
