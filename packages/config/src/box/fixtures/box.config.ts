import { defineBoxConfig } from '../config.ts'

const space = { file: './tokens.stylex.ts', export: 'space' } as const

export default defineBoxConfig({
	output: './Box.gen.tsx',
	props: {
		layout: {
			type: 'enum',
			values: {
				stack: { display: 'flex', flexDirection: 'column' },
				grid: { display: 'grid' },
			},
		},
		grow: { type: 'enum', values: { 0: { flexGrow: 0 }, 1: { flexGrow: 1 } } },
		pl: { type: 'token', ...space, properties: ['paddingLeft'] },
		px: {
			type: 'token',
			...space,
			properties: ['paddingLeft', 'paddingRight'],
		},
		tone: {
			type: 'token',
			file: './tokens.stylex.ts',
			export: 'tone',
			properties: ['color'],
		},
		italic: { type: 'flag', style: { fontStyle: 'italic' } },
	},
})
