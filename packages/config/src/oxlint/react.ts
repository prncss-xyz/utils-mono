import type { OxlintConfig } from 'oxlint'

import { jsxFiles } from './jsxFiles.ts'

/**
 * Shared React oxlint config, meant to be listed in `extends` after the core
 * config. The rules of hooks and the React Compiler rules apply to all JS and
 * TS files, since hooks can live outside JSX; the other `react` rules apply
 * only to JSX and TSX files.
 */
const lintConfig: OxlintConfig = {
	overrides: [
		{
			files: ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'],
			plugins: ['react'],
			rules: {
				'react/error-boundaries': 'error',
				'react/exhaustive-deps': 'error',
				'react/globals': 'error',
				'react/immutability': 'error',
				'react/incompatible-library': 'error',
				'react/preserve-manual-memoization': 'error',
				'react/purity': 'error',
				'react/refs': 'error',
				'react/rules-of-hooks': 'error',
				'react/set-state-in-effect': 'error',
				'react/set-state-in-render': 'error',
				'react/static-components': 'error',
				'react/unsupported-syntax': 'error',
				'react/use-memo': 'error',
			},
		},
		{
			files: jsxFiles,
			plugins: ['react'],
			rules: {
				'react/button-has-type': 'error',
				'react/jsx-key': 'error',
				'react/jsx-no-duplicate-props': 'error',
				'react/jsx-no-target-blank': 'error',
				'react/jsx-no-undef': 'error',
				'react/no-children-prop': 'error',
				'react/no-danger-with-children': 'error',
				'react/no-unknown-property': 'error',
				'react/void-dom-elements-no-children': 'error',
			},
		},
	],
}

export default lintConfig
