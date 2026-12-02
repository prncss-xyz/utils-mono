import type { OxlintConfig } from 'vite-plus/lint'

import shared, { ignorePatterns } from './packages/config/src/oxlint.ts'

const lintConfig: OxlintConfig = {
	extends: [shared],
	ignorePatterns,
	plugins: [],
	settings: {
		react: {
			version: '19.2.3',
		},
	},
}

export default lintConfig
