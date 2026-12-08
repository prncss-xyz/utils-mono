import type { OxlintConfig } from 'vite-plus/lint'

import core, { ignorePatterns } from './packages/config/src/oxlint/core.ts'
import react from './packages/config/src/oxlint/react.ts'
import stylex from './packages/config/src/oxlint/stylex.ts'

const lintConfig: OxlintConfig = {
	extends: [core, react, stylex],
	ignorePatterns,
	plugins: [],
	settings: {
		react: {
			version: '19.2.3',
		},
	},
}

export default lintConfig
