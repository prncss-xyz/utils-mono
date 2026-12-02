import type { OxfmtConfig } from 'oxfmt'

import { ignorePatterns } from './ignorePatterns.ts'

/**
 * Shared oxfmt config. oxfmt has no `extends`, so spread it into the
 * consumer's config.
 */
const fmtConfig: OxfmtConfig = {
	arrowParens: 'always',
	ignorePatterns,
	jsxSingleQuote: true,
	printWidth: 80,
	semi: false,
	singleQuote: true,
	sortImports: true,
	sortPackageJson: true,
	trailingComma: 'all',
	useTabs: true,
}

export default fmtConfig
