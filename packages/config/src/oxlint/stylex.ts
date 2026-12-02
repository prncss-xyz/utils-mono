import type { OxlintConfig } from 'oxlint'

import { jsxFiles } from './jsxFiles.ts'

/**
 * Shared StyleX oxlint config, meant to be listed in `extends` after the core
 * config. Its rules apply only to JSX and TSX files. It has no rules yet.
 */
const lintConfig: OxlintConfig = {
	overrides: [
		{
			files: jsxFiles,
			rules: {},
		},
	],
}

export default lintConfig
