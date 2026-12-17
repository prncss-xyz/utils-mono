'use client'
import { type TouchEvent, useRef } from 'react'

import { invariant } from '../../functions'

type Point = { x: number; y: number }

export type Swipe = { axis: 'x' | 'y'; direction: -1 | 1 }

function sgn(n: number) {
	if (n > 0) return 1
	if (n < 0) return -1
	throw new Error('unexpected value')
}

export function detectSwipe(
	start: Point,
	end: Point,
	threshold: number,
): Swipe | undefined {
	const dx = end.x - start.x
	const dy = end.y - start.y
	if (Math.abs(dx) > Math.abs(dy)) {
		if (Math.abs(dx) > threshold) return { axis: 'x', direction: sgn(dx) }
		return undefined
	}
	if (Math.abs(dy) > Math.abs(dx)) {
		if (Math.abs(dy) > threshold) return { axis: 'y', direction: sgn(dy) }
		return undefined
	}
	return undefined
}

export function useRegisterSwipe({
	onSwipeX,
	onSwipeY,
	threshold = 50,
}: {
	onSwipeX?: (d: -1 | 1) => void
	onSwipeY?: (d: -1 | 1) => void
	threshold?: number
}) {
	const touchStart = useRef<Point>(undefined)

	return {
		onTouchStart: (e: TouchEvent) => {
			const touch = e.targetTouches[0]
			invariant(touch, 'A touch must start the gesture')
			touchStart.current = { x: touch.clientX, y: touch.clientY }
		},
		onTouchEnd: (e: TouchEvent) => {
			const start = touchStart.current
			if (!start) return
			touchStart.current = undefined
			const touch = e.changedTouches[0]
			invariant(touch, 'A touch must end the gesture')
			const swipe = detectSwipe(
				start,
				{ x: touch.clientX, y: touch.clientY },
				threshold,
			)
			if (swipe?.axis === 'x') onSwipeX?.(swipe.direction)
			if (swipe?.axis === 'y') onSwipeY?.(swipe.direction)
		},
	}
}
