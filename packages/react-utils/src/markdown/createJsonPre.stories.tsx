import { expect, waitFor } from 'storybook/test'

import preview from '../../.storybook/preview'
import { createJsonPre } from './createJsonPre'

const JsonPre = createJsonPre({ light: 'github-light', dark: 'github-dark' })

const meta = preview.meta({
	component: JsonPre,
	parameters: { layout: 'padded' },
	tags: ['autodocs'],
})

export default meta

export const Default = meta.story({
	args: {
		u: {
			name: 'Timer Demo',
			version: '1.0.0',
			active: true,
			tags: ['react', 'stylex', 'shiki'],
		},
	},
	play: async ({ args, canvasElement }) => {
		await waitFor(
			() => expect(canvasElement.querySelector('pre > code')).not.toBeNull(),
			{ timeout: 10_000 },
		)
		await expect(canvasElement.querySelector('pre')?.textContent).toBe(
			JSON.stringify(args.u, null, 2),
		)
	},
})

export const Nested = meta.story({
	args: {
		u: {
			id: 'task-12345',
			status: 'in-progress',
			creator: { name: 'Ada', role: 'Engineer' },
			stats: { linesAdded: 67, files: ['a.tsx', 'b.tsx'] },
			metadata: null,
		},
	},
})
