import type { OxlintConfig } from 'oxlint'

import { jsxFiles } from './jsxFiles.ts'

/**
 * Shared StyleX oxlint config, meant to be listed in `extends` after the core
 * config. Its rules, from `@stylexjs/eslint-plugin`, apply only to JSX and TSX
 * files.
 */
const lintConfig: OxlintConfig = {
	overrides: [
		{
			files: jsxFiles,
			jsPlugins: [
				{
					name: 'stylex',
					specifier: import.meta.resolve('@stylexjs/eslint-plugin'),
				},
			],
			rules: {
				'stylex/enforce-extension': 'error',
				'stylex/no-conflicting-props': 'error',
				'stylex/no-legacy-contextual-styles': 'error',
				'stylex/no-lookahead-selectors': 'error',
				'stylex/no-nonstandard-styles': 'error',
				'stylex/no-unused': 'error',
				'stylex/valid-shorthands': 'error',
				'stylex/valid-styles': 'error',
			},
		},
	],
}

export default lintConfig
