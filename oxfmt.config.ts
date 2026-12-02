import type { OxfmtConfig } from 'vite-plus/fmt'

import shared from './packages/config/src/oxfmt.ts'

const fmtConfig: OxfmtConfig = {
	...shared,
}

export default fmtConfig
