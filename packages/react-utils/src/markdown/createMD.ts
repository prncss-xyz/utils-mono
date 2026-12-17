import { Buffer } from 'node:buffer'

import { toString as hastToString } from 'hast-util-to-string'
import type { ComponentType, ReactNode } from 'react'
import * as prod from 'react/jsx-runtime'
import rehypeMermaid from 'rehype-mermaid'
import rehypePrettyCode, {
	type Options as PrettyCodeOptions,
} from 'rehype-pretty-code'
import rehypeReact, { type Components } from 'rehype-react'
import rehypeSanitize from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import breaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import parse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { type BundledTheme, createHighlighter } from 'shiki'
import { unified } from 'unified'

import { invariant } from '../functions'
import { rehypeListDepth } from './listDepth'

const svgDataUriPrefix = 'data:image/svg+xml,'

function prepareMermaidSvgDataUri(value: string, fontCss: string) {
	if (!value.startsWith(svgDataUriPrefix)) return value

	const svg = decodeURIComponent(value.slice(svgDataUriPrefix.length))
	const preparedSvg = svg
		.replace(/<svg\b(?![^>]*\bxml:space=)/, "<svg xml:space='preserve'")
		.replace(/(<svg\b[^>]*>)/, `$1<style>${fontCss}</style>`)
	return `${svgDataUriPrefix}${encodeURIComponent(preparedSvg)}`
}

function rehypePrepareMermaidSvg(fontCss: string) {
	type Node = {
		type: string
		tagName?: string
		properties?: Record<string, unknown>
		children?: Node[]
	}
	return () => (tree: Node) => {
		function visit(node: Node) {
			const { properties } = node
			if (
				properties &&
				node.type === 'element' &&
				(node.tagName === 'img' || node.tagName === 'source')
			) {
				for (const property of ['src', 'srcset']) {
					const value = properties[property]
					if (typeof value === 'string') {
						properties[property] = prepareMermaidSvgDataUri(value, fontCss)
					}
				}
			}
			for (const child of node.children ?? []) visit(child)
		}
		visit(tree)
	}
}

const mermaidCodeBlockPattern =
	/(?:^|\n)(`{3,}|~{3,})mermaid[^\n]*\n([\s\S]*?)\n\1(?=\n|$)/g

function getMermaidDiagramText(markdown: string) {
	const diagrams = [...markdown.matchAll(mermaidCodeBlockPattern)].map(
		(match) => {
			const diagram = match[2]
			invariant(diagram !== undefined)
			return diagram
		},
	)
	if (!diagrams.length) return
	return [...new Set(diagrams.join(''))].join('')
}

function createMdParser() {
	return unified().use(parse).use(remarkGfm).use(breaks).use(remarkRehype, {})
}

const toTextParser = createMdParser()

export async function mdToText(children: string) {
	const tree = await toTextParser.run(toTextParser.parse(children))
	return hastToString(tree)
}

type SectionProps = { children?: ReactNode; index: number }

function rehypeSections() {
	type Node = {
		type: string
		tagName?: string
		properties?: Record<string, unknown>
		children?: Node[]
	}
	type Section = Node & { children: Node[] }
	return (tree: Node) => {
		let section: Section = {
			type: 'element',
			tagName: 'md-section',
			properties: { index: 0 },
			children: [],
		}
		const children: Node[] = [section]
		let index = 0
		for (const child of tree.children ?? []) {
			if (
				child.type === 'element' &&
				child.tagName === 'h2' &&
				section.children.length > 0
			) {
				section = {
					type: 'element',
					tagName: 'md-section',
					properties: { index: ++index },
					children: [],
				}
				children.push(section)
			}
			section.children.push(child)
		}
		tree.children = children
	}
}

export type MarkdownOptions = {
	/** Chromium binary used to render mermaid diagrams. Defaults to the one bundled with Playwright. */
	chromiumExecutablePath?: string
	fontFamily: string
	getFontCss: (text: string) => Promise<string>
	shikiThemes: { light: BundledTheme; dark: BundledTheme }
}

export function createMarkdown({
	chromiumExecutablePath,
	fontFamily,
	getFontCss,
	shikiThemes,
}: MarkdownOptions) {
	const fontCssPromises = new Map<string, Promise<string>>()

	function getMermaidFontCss(diagramText: string) {
		let promise = fontCssPromises.get(diagramText)
		if (!promise) {
			promise = getFontCss(diagramText)
			fontCssPromises.set(diagramText, promise)
		}
		return promise
	}

	const highlighter = createHighlighter({
		langs: [
			'tsx',
			'typescript',
			'javascript',
			'jsx',
			'json',
			'bash',
			'css',
			'html',
			'markdown',
			'diff',
		],
		themes: [shikiThemes.light, shikiThemes.dark],
	})

	const prettyCodeOptions = {
		defaultLang: {
			block: 'txt',
			inline: 'txt',
		},
		getHighlighter: () => highlighter,
		keepBackground: false,
		theme: shikiThemes,
	} satisfies PrettyCodeOptions

	async function createParser(markdown: string) {
		const parser = createMdParser().use(rehypeSanitize).use(rehypeListDepth)
		const mermaidDiagramText = getMermaidDiagramText(markdown)
		if (mermaidDiagramText) {
			const mermaidFontCss = await getMermaidFontCss(mermaidDiagramText)
			const mermaidFontCssUrl = `data:text/css;base64,${Buffer.from(
				mermaidFontCss,
			).toString('base64')}`
			const mermaidConfig = {
				htmlLabels: false,
				fontFamily,
				themeVariables: {
					fontFamily,
				},
			}
			parser
				.use(rehypeMermaid, {
					strategy: 'img-svg',
					css: mermaidFontCssUrl,
					// `img-svg` is isolated from the page, so both themes need native SVG
					// labels and the explicitly loaded site font.
					mermaidConfig,
					dark: {
						...mermaidConfig,
						theme: 'dark',
					},
					launchOptions: {
						// Diagrams only need SVG layout. Avoid GPU initialization in the
						// headless renderer, which can stall local file navigation.
						args: ['--disable-gpu'],
						executablePath: chromiumExecutablePath,
					},
				})
				.use(rehypePrepareMermaidSvg(mermaidFontCss))
		}
		return parser.use(rehypePrettyCode, prettyCodeOptions)
	}

	async function getParser(
		components: Partial<Components>,
		markdown: string,
		Section?: ComponentType<SectionProps>,
	) {
		const parser = await createParser(markdown)
		if (Section) parser.use(rehypeSections)
		return parser.use(rehypeReact, {
			Fragment: prod.Fragment,
			components: {
				...components,
				...(Section && { 'md-section': Section }),
			},
			jsx: prod.jsx,
			jsxs: prod.jsxs,
		})
	}

	return {
		createMD(
			defaultComponents: Partial<Components>,
			Section?: ComponentType<SectionProps>,
		) {
			return async function MD({ children }: { children: string }) {
				const parser = await getParser(defaultComponents, children, Section)
				const { result } = await parser.process(children)
				return result
			}
		},
		async mdToHtml(md: string) {
			const result = await (
				await createParser(md)
			)
				.use(rehypeStringify)
				.process(md)
			return String(result)
		},
	}
}
