import { describe, expect, it } from 'vite-plus/test'

import { detectSwipe } from '.'

describe('detectSwipe', () => {
	const origin = { x: 100, y: 100 }

	it.each([
		{ end: { x: 160, y: 110 }, expected: { axis: 'x', direction: 1 } },
		{ end: { x: 40, y: 90 }, expected: { axis: 'x', direction: -1 } },
		{ end: { x: 110, y: 160 }, expected: { axis: 'y', direction: 1 } },
		{ end: { x: 90, y: 40 }, expected: { axis: 'y', direction: -1 } },
		{ end: { x: 150, y: 100 }, expected: undefined },
		{ end: { x: 100, y: 50 }, expected: undefined },
		{ end: { x: 160, y: 160 }, expected: undefined },
		{ end: { x: 100, y: 100 }, expected: undefined },
	])('swipe to $end yields $expected', ({ end, expected }) => {
		expect(detectSwipe(origin, end, 50)).toEqual(expected)
	})
})
