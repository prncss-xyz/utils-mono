import { toJsxRuntime } from 'hast-util-to-jsx-runtime'
import { type ReactNode, useEffect, useState } from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'
import { type BundledTheme, createHighlighter } from 'shiki'

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>

export function createJsonPre(shikiThemes: {
	light: BundledTheme
	dark: BundledTheme
}) {
	const highlighterPromise = createHighlighter({
		langs: ['json'],
		themes: [shikiThemes.light, shikiThemes.dark],
	})

	let cachedHighlighter: Highlighter | null = null

	void highlighterPromise.then((highlighter) => {
		cachedHighlighter = highlighter
	})

	function highlightJson(highlighter: Highlighter, jsonStr: string): ReactNode {
		const hast = highlighter.codeToHast(jsonStr, {
			lang: 'json',
			themes: shikiThemes,
			transformers: [
				{
					pre(node) {
						const currentClass = node.properties.className
						const currentClasses = Array.isArray(currentClass)
							? currentClass.map(String)
							: []
						node.properties.className = currentClasses
					},
				},
			],
		})
		return toJsxRuntime(hast, { Fragment, jsx, jsxs })
	}

	return function JsonPre({ u }: { u: unknown }) {
		const jsonStr = JSON.stringify(u, null, 2)

		const [highlighter, setHighlighter] = useState<Highlighter | null>(
			() => cachedHighlighter,
		)

		useEffect(() => {
			let active = true
			void highlighterPromise.then((highlighter) => {
				if (!active) return
				setHighlighter(highlighter)
			})
			return () => {
				active = false
			}
		}, [])

		if (highlighter === null) return <pre>{jsonStr}</pre>
		return highlightJson(highlighter, jsonStr)
	}
}
