'use client'

import { useLayoutEffect } from 'react'

const LAYER_ORDER_STYLE_ID = 'stylex-layer-order'

const DEV_WEBFONT_CSS_PATH = '/@webfonts/webfonts.css'

const DEV_STYLEX_CSS_PATH = '/virtual:stylex.css'

/**
 * Keeps a `<style>` declaring `@layer reset;` as the first child of `<head>`, so the reset layer
 * from `@prncss-xyz/react-utils/reset.css` always has the lowest cascade precedence.
 */
function ensureResetLayerFirst() {
	const head = document.head
	let style = document.getElementById(LAYER_ORDER_STYLE_ID)
	if (!style) {
		style = document.createElement('style')
		style.id = LAYER_ORDER_STYLE_ID
		style.textContent = '@layer reset;'
	}
	if (head.firstChild !== style) head.insertBefore(style, head.firstChild)
}

/**
 * Dev-only stylesheet wiring for Vite apps using StyleX and `vite-plugin-webfont-dl`. Renders nothing in production.
 *
 * - Links the StyleX dev stylesheet (`/virtual:stylex.css`).
 * - Links the webfont dev middleware stylesheet (`/@webfonts/webfonts.css`), for frameworks such as Waku
 *   whose dev SSR document bypasses Vite's `transformIndexHtml` hook, where the webfont plugin injects it.
 * - Guarantees `@layer reset` is declared before the StyleX layers. StyleX's `devMode: 'css-only'` makes
 *   Vite prepend its stylesheet to `<head>`, which would otherwise declare `@layer reset` last and let the
 *   reset override StyleX rules. A `MutationObserver` reasserts the order whenever Vite reorders `<head>`
 *   (e.g. on HMR).
 */
export function DevStyleXInject() {
	useLayoutEffect(() => {
		if (!import.meta.env.DEV) return
		ensureResetLayerFirst()
		const observer = new MutationObserver(ensureResetLayerFirst)
		observer.observe(document.head, { childList: true })
		return () => observer.disconnect()
	}, [])

	if (!import.meta.env.DEV) return null
	return (
		<>
			<link href={DEV_WEBFONT_CSS_PATH} rel='stylesheet' precedence='high' />
			<link href={DEV_STYLEX_CSS_PATH} rel='stylesheet' precedence='high' />
		</>
	)
}
