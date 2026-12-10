import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import { parseSync } from 'oxc-parser'

import type { BoxConfig, BoxPropConfig, StyleObject } from './config.ts'

/**
 * The source rendered from a Box config, and the path it belongs at.
 */
export type GeneratedBox = {
	readonly outputPath: string
	readonly source: string
}

const reservedPropNames = new Set([
	'as',
	'style',
	'rest',
	'Element',
	'styleProps',
	'defaultElement',
	'stylex',
	'undefined',
	'NaN',
	'Infinity',
])

const fixedModuleNames = [
	'stylex',
	'React',
	'Box',
	'BoxProps',
	'BoxBaseProps',
	'defaultElement',
]

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumericKey(key: string) {
	return /^(0|[1-9]\d*)$/.test(key) && String(Number(key)) === key
}

function isIdentifierName(name: string) {
	return /^[A-Za-z_$][\w$]*$/.test(name)
}

function isBindingIdentifier(name: string) {
	return (
		isIdentifierName(name) &&
		parseSync('identifier.ts', `let ${name}`, {
			showSemanticErrors: true,
			sourceType: 'module',
		}).errors.length === 0
	)
}

/**
 * Renders `text` as a single-quoted JS string literal.
 */
function quote(text: string) {
	const escaped = JSON.stringify(text).slice(1, -1)
	const unescapedDouble = escaped.replaceAll('\\"', '"')
	const escapedSingle = unescapedDouble.replaceAll("'", "\\'")
	return `'${escapedSingle}'`
}

function formatKey(key: string) {
	return isNumericKey(key) || isIdentifierName(key) ? key : quote(key)
}

function formatKeyType(key: string) {
	return isNumericKey(key) ? key : quote(key)
}

function formatAccess(object: string, key: string) {
	if (isIdentifierName(key)) return `${object}.${key}`
	return `${object}[${isNumericKey(key) ? key : quote(key)}]`
}

function formatValue(value: string | number) {
	return typeof value === 'string' ? quote(value) : String(value)
}

function displayPath(path: string) {
	return relative(process.cwd(), path).split(sep).join('/')
}

function relativePath(fromDir: string, file: string) {
	const path = relative(fromDir, file).split(sep).join('/')
	return path.startsWith('.') ? path : `./${path}`
}

function importSpecifier(fromDir: string, file: string) {
	return relativePath(fromDir, file).replace(/\.(ts|tsx|js|jsx)$/, '')
}

function assertStyleObject(
	value: unknown,
	entry: string,
): asserts value is StyleObject {
	assert(isRecord(value), `${entry} must be a style object`)
	for (const [property, propertyValue] of Object.entries(value)) {
		assert(
			typeof propertyValue === 'string' || typeof propertyValue === 'number',
			`${entry}.${property} must be a string or a number`,
		)
	}
}

function assertPropConfig(
	value: unknown,
	entry: string,
): asserts value is BoxPropConfig {
	assert(isRecord(value), `${entry} must be an object`)
	switch (value.type) {
		case 'token':
			assert(typeof value.file === 'string', `${entry}.file must be a string`)
			assert(
				typeof value.export === 'string',
				`${entry}.export must be a string`,
			)
			assert(
				Array.isArray(value.properties) &&
					value.properties.every((property) => typeof property === 'string'),
				`${entry}.properties must be an array of strings`,
			)
			return
		case 'enum':
			assert(isRecord(value.values), `${entry}.values must be an object`)
			for (const [name, style] of Object.entries(value.values)) {
				assertStyleObject(style, `${entry}.values.${name}`)
			}
			return
		case 'flag':
			assertStyleObject(value.style, `${entry}.style`)
			return
		default:
			assert.fail(`${entry}.type must be 'token', 'enum' or 'flag'`)
	}
}

function assertBoxConfig(
	value: unknown,
	configPath: string,
): asserts value is BoxConfig {
	const entry = displayPath(configPath)
	assert(isRecord(value), `${entry}: default export must be a Box config`)
	assert(typeof value.output === 'string', `${entry}: output must be a string`)
	assert(isRecord(value.props), `${entry}: props must be an object`)
	for (const [name, prop] of Object.entries(value.props)) {
		assertPropConfig(prop, `${entry}: props.${name}`)
	}
}

/**
 * Imports a Box config module and asserts that its default export is a Box
 * config.
 */
export async function loadBoxConfig(configPath: string) {
	assert(existsSync(configPath), `Box config ${configPath} not found`)
	const module: { default?: unknown } = await import(
		pathToFileURL(configPath).href
	)
	assertBoxConfig(module.default, configPath)
	return module.default
}

/**
 * Reads the keys of `export const <exportName> = defineVars({ ... })` in a
 * token file, in source order. Fails on any other shape.
 */
function readTokenKeys(file: string, exportName: string, entry: string) {
	assert(
		existsSync(file),
		`${entry}: token file ${displayPath(file)} not found`,
	)
	const { program, errors } = parseSync(file, readFileSync(file, 'utf8'))
	assert(
		errors.length === 0,
		`${entry}: cannot parse ${displayPath(file)}: ${errors[0]?.message}`,
	)
	const declarator = program.body
		.flatMap((statement) => {
			if (statement.type !== 'ExportNamedDeclaration') return []
			const variables = statement.declaration
			if (variables?.type !== 'VariableDeclaration') return []
			return variables.declarations.map((declaration) => ({
				kind: variables.kind,
				declaration,
			}))
		})
		.find(
			({ declaration }) =>
				declaration.id.type === 'Identifier' &&
				declaration.id.name === exportName,
		)
	assert(
		declarator,
		`${entry}: ${displayPath(file)} has no \`export const ${exportName}\``,
	)
	const shape = `${entry}: \`${exportName}\` in ${displayPath(file)} must be \`export const ${exportName} = defineVars({ <literal keys> })\``
	const init = declarator.declaration.init
	assert(
		declarator.kind === 'const' &&
			init?.type === 'CallExpression' &&
			init.callee.type === 'Identifier' &&
			init.callee.name === 'defineVars' &&
			init.arguments.length === 1,
		shape,
	)
	const argument = init.arguments[0]
	assert(argument?.type === 'ObjectExpression', shape)
	const keys = argument.properties.map((property) => {
		assert(
			property.type === 'Property' &&
				property.kind === 'init' &&
				!property.computed &&
				!property.method &&
				!property.shorthand,
			shape,
		)
		const { key } = property
		if (key.type === 'Identifier') return key.name
		assert(
			key.type === 'Literal' &&
				(typeof key.value === 'string' || typeof key.value === 'number'),
			shape,
		)
		return String(key.value)
	})
	assert(keys.length > 0, shape)
	assert(
		!keys.includes('__proto__'),
		`${entry}: key \`__proto__\` in \`${exportName}\` of ${displayPath(file)} is not allowed`,
	)
	assert(
		new Set(keys).size === keys.length,
		`${entry}: duplicate keys in \`${exportName}\` of ${displayPath(file)}`,
	)
	return keys
}

function renderStyle(entries: readonly (readonly [string, string])[]) {
	const [first] = entries
	if (entries.length === 1 && first) {
		return `{ ${formatKey(first[0])}: ${first[1]} }`
	}
	const lines = entries.map(
		([property, value]) => `\t\t${formatKey(property)}: ${value},`,
	)
	return `{\n${lines.join('\n')}\n\t}`
}

function renderStyleObject(style: StyleObject, entry: string) {
	const entries = Object.entries(style)
	assert(entries.length > 0, `${entry} must set at least one property`)
	return renderStyle(
		entries.map(([property, value]) => {
			assert(
				typeof value !== 'number' || Number.isFinite(value),
				`${entry}.${property} must be a finite number`,
			)
			return [property, formatValue(value)] as const
		}),
	)
}

function renderCreate(
	name: string,
	variants: readonly (readonly [string, string])[],
) {
	const lines = variants.map(([key, style]) => `\t${formatKey(key)}: ${style},`)
	return `const ${name} = stylex.create({\n${lines.join('\n')}\n})`
}

type RenderedProp = {
	readonly name: string
	readonly type: string
	readonly create: string
	readonly apply: string
}

/**
 * Renders the Box component source for a Box config located at `configPath`.
 * Relative paths of the config resolve from the config's directory.
 */
export function renderBox(config: BoxConfig, configPath: string): GeneratedBox {
	const configLabel = displayPath(configPath)
	assert(
		config.output.endsWith('.tsx'),
		`${configLabel}: output must be a path ending with .tsx`,
	)
	const configDir = dirname(configPath)
	const outputPath = resolve(configDir, config.output)
	const outputDir = dirname(outputPath)
	const moduleNames = new Map(
		fixedModuleNames.map((name) => [name, 'the generated module']),
	)
	function claimModuleName(name: string, owner: string) {
		const previous = moduleNames.get(name)
		assert(
			previous === undefined || previous === owner,
			`${owner}: name \`${name}\` is already used by ${previous}`,
		)
		moduleNames.set(name, owner)
	}
	const imports = new Map<string, Set<string>>()
	const propNames = Object.keys(config.props)

	const props = Object.entries(config.props).map(
		([name, prop]): RenderedProp => {
			const entry = `${configLabel}: props.${name}`
			assert(
				isBindingIdentifier(name),
				`${entry}: prop name must be an identifier`,
			)
			assert(
				!reservedPropNames.has(name) &&
					!(name in Object.prototype) &&
					!propNames.some((other) => `${other}Styles` === name),
				`${entry}: prop name \`${name}\` is reserved`,
			)
			const stylesName = `${name}Styles`
			claimModuleName(stylesName, entry)
			switch (prop.type) {
				case 'token': {
					const file = resolve(configDir, prop.file)
					const keys = readTokenKeys(file, prop.export, entry)
					claimModuleName(prop.export, displayPath(file))
					const specifier = importSpecifier(outputDir, file)
					imports.set(
						specifier,
						(imports.get(specifier) ?? new Set()).add(prop.export),
					)
					return {
						name,
						type: keys.map(formatKeyType).join(' | '),
						create: renderCreate(
							stylesName,
							keys.map((key) => [
								key,
								renderStyle(
									prop.properties.map(
										(property) =>
											[property, formatAccess(prop.export, key)] as const,
									),
								),
							]),
						),
						apply: `${name} !== undefined && ${stylesName}[${name}]`,
					}
				}
				case 'enum': {
					const values = Object.entries(prop.values)
					assert(values.length > 0, `${entry}: values must not be empty`)
					assert(
						!Object.keys(prop.values).includes('__proto__'),
						`${entry}: value name \`__proto__\` is not allowed`,
					)
					return {
						name,
						type: values.map(([key]) => formatKeyType(key)).join(' | '),
						create: renderCreate(
							stylesName,
							values.map(([key, style]) => [
								key,
								renderStyleObject(style, `${entry}.values.${key}`),
							]),
						),
						apply: `${name} !== undefined && ${stylesName}[${name}]`,
					}
				}
				case 'flag':
					return {
						name,
						type: 'boolean',
						create: renderCreate(stylesName, [
							['on', renderStyleObject(prop.style, `${entry}.style`)],
						]),
						apply: `${name} && ${stylesName}.on`,
					}
			}
		},
	)

	const importLines = [...imports]
		.toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(
			([specifier, names]) =>
				`import { ${[...names].toSorted().join(', ')} } from ${quote(specifier)}`,
		)

	const source = [
		[
			'/**',
			` * Generated by the Box generator from \`${relativePath(outputDir, configPath)}\`.`,
			` * Do not edit: change the config, then regenerate.`,
			' */',
			"import * as stylex from '@stylexjs/stylex'",
		].join('\n'),
		...(importLines.length > 0 ? [importLines.join('\n')] : []),
		...props.map(({ create }) => create),
		[
			'type BoxBaseProps<E extends React.ElementType = React.ElementType> = {',
			'\tas?: E',
			...props.map(({ name, type }) => `\t${name}?: ${type}`),
			'\tstyle?: stylex.StyleXStyles',
			'}',
		].join('\n'),
		[
			'export type BoxProps<E extends React.ElementType> = BoxBaseProps<E> &',
			'\tOmit<',
			'\t\tReact.ComponentProps<E>,',
			"\t\tkeyof BoxBaseProps | 'className' | 'style' | 'color' | 'background'",
			'\t>',
		].join('\n'),
		"const defaultElement = 'div'",
		[
			'export function Box<E extends React.ElementType = typeof defaultElement>({',
			'\tas,',
			...props.map(({ name }) => `\t${name},`),
			'\tstyle,',
			'\t...rest',
			'}: BoxProps<E>) {',
			'\tconst Element = as || defaultElement',
			'\tconst styleProps = stylex.props([',
			...props.map(({ apply }) => `\t\t${apply},`),
			'\t\tstyle,',
			'\t])',
			'\treturn <Element {...rest} {...styleProps} />',
			'}',
		].join('\n'),
	].join('\n\n')

	return { outputPath, source: `${source}\n` }
}

/**
 * Tells whether the file at the output path holds exactly the generated source.
 */
export function isBoxUpToDate({ outputPath, source }: GeneratedBox) {
	return existsSync(outputPath) && readFileSync(outputPath, 'utf8') === source
}

/**
 * Writes the generated source to its output path.
 */
export function writeBox({ outputPath, source }: GeneratedBox) {
	writeFileSync(outputPath, source)
}
