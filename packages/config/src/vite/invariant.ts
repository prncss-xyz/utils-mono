import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'

import MagicString, { type SourceMap } from 'magic-string'
import type { ImportDeclarationSpecifier, ModuleExportName } from 'oxc-parser'
import {
	parseAndWalk,
	ScopeTracker,
	ScopeTrackerImport,
	walk,
} from 'oxc-walker'
import type { Plugin } from 'vite-plus'

const invariantName = 'invariant'
const guardPrefix = 'import.meta.env.PROD ? undefined : ('

/**
 * Tells whether an import source refers to a module whose `invariant` export
 * should have its messages guarded.
 */
export type InvariantSourceMatcher = (source: string) => Promise<boolean>

function withoutQuery(id: string) {
	const end = id.indexOf('?')
	return end === -1 ? id : id.slice(0, end)
}

function exportName(name: ModuleExportName) {
	return name.type === 'Literal' ? name.value : name.name
}

/**
 * Wraps the message argument of every call to an imported `invariant` in an
 * `import.meta.env.PROD` guard, so that a Vite production build of the code
 * that consumes the output can drop the message. Calls are matched through
 * scope analysis: aliased imports are followed and shadowing bindings are left
 * alone. In production the message argument is no longer evaluated.
 *
 * @param code the module source, JavaScript or TypeScript
 * @param filename the module path, used to infer its language
 * @param isInvariantSource decides which import sources provide `invariant`
 * @returns the transformed code with its source map, or `null` when no call
 * was guarded
 */
export async function guardInvariantMessages(
	code: string,
	filename: string,
	isInvariantSource: InvariantSourceMatcher,
): Promise<{ code: string; map: SourceMap } | null> {
	const scopeTracker = new ScopeTracker({ preserveExitedScopes: true })
	const { program, errors } = parseAndWalk(code, filename, { scopeTracker })
	const [error] = errors
	if (error) throw new Error(`${filename}: ${error.message}`)
	scopeTracker.freeze()

	const specifiers = new Set<ImportDeclarationSpecifier>()
	for (const node of program.body) {
		if (node.type !== 'ImportDeclaration' || node.importKind === 'type')
			continue
		const matching = node.specifiers.filter(
			(specifier) =>
				specifier.type === 'ImportSpecifier' &&
				specifier.importKind === 'value' &&
				exportName(specifier.imported) === invariantName,
		)
		if (matching.length === 0) continue
		if (!(await isInvariantSource(node.source.value))) continue
		for (const specifier of matching) specifiers.add(specifier)
	}
	if (specifiers.size === 0) return null

	const s = new MagicString(code)
	walk(program, {
		scopeTracker,
		enter(node) {
			if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier')
				return
			const message = node.arguments[1]
			if (message === undefined || message.type === 'SpreadElement') return
			const declaration = scopeTracker.getDeclaration(node.callee.name)
			if (
				!(declaration instanceof ScopeTrackerImport) ||
				!specifiers.has(declaration.node)
			)
				return
			s.prependLeft(message.start, guardPrefix)
			s.appendRight(message.end, ')')
		},
	})
	if (!s.hasChanged()) return null
	return {
		code: s.toString(),
		map: s.generateMap({ hires: true, source: filename, includeContent: true }),
	}
}

function specifierPackage(specifier: string) {
	const parts = specifier.split('/')
	return (
		specifier.startsWith('@') ? parts.slice(0, 2) : parts.slice(0, 1)
	).join('/')
}

/**
 * Creates a predicate telling whether a resolved module id belongs to one of
 * `packages`. An absolute path belongs to the package named by the nearest
 * `package.json` that has a `name`; any other id, such as an external bare
 * specifier, belongs to the package it names. Lookups are cached per
 * directory.
 *
 * @param packages the package names to match
 */
export function createPackageMatcher(packages: readonly string[]) {
	const names = new Map<string, string | undefined>()
	function directoryPackage(directory: string): string | undefined {
		if (names.has(directory)) return names.get(directory)
		const manifest = join(directory, 'package.json')
		const own = existsSync(manifest)
			? (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string }).name
			: undefined
		const parent = dirname(directory)
		const name =
			own ?? (parent === directory ? undefined : directoryPackage(parent))
		names.set(directory, name)
		return name
	}
	return (id: string) => {
		const path = withoutQuery(id)
		const name = isAbsolute(path)
			? directoryPackage(dirname(path))
			: specifierPackage(path)
		return name !== undefined && packages.includes(name)
	}
}

/** Options of {@link invariantPlugin}. */
export type InvariantPluginOptions = {
	/**
	 * Names of the packages whose `invariant` export is guarded. An import
	 * matches when it resolves to a module of one of these packages, whether
	 * that module is a source file of the workspace or a published build.
	 */
	packages: readonly string[]
}

/**
 * Applies {@link guardInvariantMessages} to every module of a build, so that
 * `invariant` messages are dropped by Vite production builds and kept
 * otherwise. Use it in the `vp pack` build of a library, where the guard is
 * kept for the consuming application, and in the build of the application
 * itself.
 */
export function invariantPlugin({ packages }: InvariantPluginOptions): Plugin {
	const belongs = createPackageMatcher(packages)
	return {
		name: 'prncss-xyz:invariant',
		transform: {
			filter: { id: /\.[cm]?[jt]sx?(?:$|\?)/, code: invariantName },
			async handler(code, id) {
				return guardInvariantMessages(
					code,
					withoutQuery(id),
					async (source) => {
						const resolved = await this.resolve(source, id)
						return resolved !== null && belongs(resolved.id)
					},
				)
			},
		},
	}
}
