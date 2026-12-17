import { readFileSync } from 'node:fs'
import { extname } from 'node:path'

import type { ExternalPluginEntry, OxlintConfig } from 'oxlint'

import type { ConfigManifest } from '../manifest.ts'
import { jsxFiles } from './jsxFiles.ts'

export { ignorePatterns } from '../ignorePatterns.ts'

const manifest: ConfigManifest = JSON.parse(
	readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
)

const jsPlugins: ExternalPluginEntry[] = [
	{
		name: 'max-file-length',
		specifier: new URL(
			`./max-file-length${extname(import.meta.url)}`,
			import.meta.url,
		).href,
	},
	...Object.entries(manifest.oxlintJsPlugins ?? {}).map(
		([name, specifier]) => ({
			name,
			specifier: import.meta.resolve(specifier),
		}),
	),
]

/**
 * Shared core oxlint config, meant to be listed in `extends`, along with the
 * optional `react` and `stylex` configs from this package.
 *
 * It enables type-aware linting, which needs the `tsrs` peer dependency
 * installed by the consumer. oxlint does not carry `ignorePatterns` over
 * through `extends`, so set `ignorePatterns` in the extending config, for
 * instance to the exported {@link ignorePatterns}. oxlint also adds its default
 * plugins to an extending config that does not set `plugins`; set `plugins: []`
 * there to keep exactly the plugins listed here.
 *
 * JS plugins named in the `oxlintJsPlugins` field of this package's manifest,
 * an object from plugin alias to package name, are resolved from this package
 * and loaded through `jsPlugins`, along with this package's own
 * `max-file-length` plugin, whose rule is on with a limit of 7000 UTF-16 code
 * units.
 *
 * The `jsx-a11y` rules apply only to JSX and TSX files. `no-console` is off in
 * `scripts` folders and in `.bench.` files.
 */
const lintConfig: OxlintConfig = {
	categories: {
		correctness: 'off',
	},
	env: {
		builtin: true,
	},
	overrides: [
		{
			files: jsxFiles,
			plugins: ['jsx-a11y'],
			rules: {
				'jsx-a11y/alt-text': 'error',
				'jsx-a11y/anchor-ambiguous-text': 'error',
				'jsx-a11y/anchor-has-content': 'error',
				'jsx-a11y/anchor-is-valid': 'error',
				'jsx-a11y/aria-activedescendant-has-tabindex': 'error',
				'jsx-a11y/aria-props': 'error',
				'jsx-a11y/aria-proptypes': 'error',
				'jsx-a11y/aria-role': 'error',
				'jsx-a11y/aria-unsupported-elements': 'error',
				'jsx-a11y/autocomplete-valid': 'error',
				'jsx-a11y/click-events-have-key-events': 'error',
				'jsx-a11y/control-has-associated-label': 'error',
				'jsx-a11y/heading-has-content': 'error',
				'jsx-a11y/html-has-lang': 'error',
				'jsx-a11y/iframe-has-title': 'error',
				'jsx-a11y/img-redundant-alt': 'error',
				'jsx-a11y/interactive-supports-focus': 'error',
				'jsx-a11y/label-has-associated-control': 'error',
				'jsx-a11y/lang': 'error',
				'jsx-a11y/media-has-caption': 'error',
				'jsx-a11y/mouse-events-have-key-events': 'error',
				'jsx-a11y/no-access-key': 'error',
				'jsx-a11y/no-aria-hidden-on-focusable': 'error',
				'jsx-a11y/no-autofocus': 'error',
				'jsx-a11y/no-distracting-elements': 'error',
				'jsx-a11y/no-interactive-element-to-noninteractive-role': 'error',
				'jsx-a11y/no-noninteractive-element-interactions': 'error',
				'jsx-a11y/no-noninteractive-element-to-interactive-role': 'error',
				'jsx-a11y/no-noninteractive-tabindex': 'error',
				'jsx-a11y/no-redundant-roles': 'error',
				'jsx-a11y/no-static-element-interactions': 'error',
				'jsx-a11y/prefer-tag-over-role': 'error',
				'jsx-a11y/role-has-required-aria-props': 'error',
				'jsx-a11y/role-supports-aria-props': 'error',
				'jsx-a11y/scope': 'error',
				'jsx-a11y/tabindex-no-positive': 'error',
			},
		},
		{
			files: ['**/scripts/**', '**/*.bench.*'],
			rules: {
				'no-console': 'off',
			},
		},
	],
	plugins: ['import', 'typescript'],
	jsPlugins,
	options: {
		denyWarnings: true,
		typeAware: true,
	},
	rules: {
		complexity: ['error', 10],
		'constructor-super': 'error',
		'for-direction': 'error',
		'func-style': ['error', 'declaration', { allowTypeAnnotation: true }],
		'max-depth': ['error', { max: 4 }],
		'max-lines-per-function': [
			'error',
			{ max: 12, skipBlankLines: false, skipComments: false, IIFEs: true },
		],
		'max-params': ['error', 3],
		'no-array-constructor': 'error',
		'no-async-promise-executor': 'error',
		'no-case-declarations': 'error',
		'no-class-assign': 'error',
		'no-compare-neg-zero': 'error',
		'no-cond-assign': 'error',
		'no-console': 'error',
		'no-const-assign': 'error',
		'no-constant-binary-expression': 'error',
		'no-constant-condition': 'error',
		'no-control-regex': 'error',
		'no-debugger': 'error',
		'no-delete-var': 'error',
		'no-dupe-class-members': 'error',
		'no-dupe-else-if': 'error',
		'no-dupe-keys': 'error',
		'no-duplicate-case': 'error',
		'no-else-return': 'error',
		'no-empty': 'error',
		'no-empty-character-class': 'error',
		'no-empty-pattern': 'error',
		'no-empty-static-block': 'error',
		'no-ex-assign': 'error',
		'no-extra-boolean-cast': 'error',
		'no-fallthrough': 'error',
		'no-func-assign': 'error',
		'no-global-assign': 'error',
		'no-import-assign': 'error',
		'no-invalid-regexp': 'error',
		'no-irregular-whitespace': 'error',
		'no-loss-of-precision': 'error',
		'no-misleading-character-class': 'error',
		'no-new-native-nonconstructor': 'error',
		'no-nonoctal-decimal-escape': 'error',
		'no-obj-calls': 'error',
		'no-prototype-builtins': 'error',
		'no-redeclare': 'off',
		'no-regex-spaces': 'error',
		'no-self-assign': 'error',
		'no-setter-return': 'error',
		'no-shadow-restricted-names': 'error',
		'no-sparse-arrays': 'error',
		'no-this-before-super': 'error',
		'no-unassigned-vars': 'error',
		'no-unexpected-multiline': 'error',
		'no-unsafe-finally': 'error',
		'no-unsafe-negation': 'error',
		'no-unsafe-optional-chaining': 'error',
		'no-unused-expressions': 'error',
		'no-unused-labels': 'error',
		'no-unused-private-class-members': 'error',
		'no-unused-vars': [
			'error',
			{
				argsIgnorePattern: '^_',
				caughtErrors: 'all',
				caughtErrorsIgnorePattern: '^_',
				varsIgnorePattern: '^_',
			},
		],
		'no-useless-backreference': 'error',
		'no-useless-catch': 'error',
		'no-useless-escape': 'error',
		'no-useless-rename': ['error'],
		'no-var': 'error',
		'no-warning-comments': [
			'error',
			{ terms: ['todo', 'fixme', 'xxx', 'hack'], location: 'anywhere' },
		],
		'no-with': 'error',
		'object-shorthand': ['error', 'always'],
		'prefer-const': 'error',
		'prefer-rest-params': 'error',
		'prefer-spread': 'error',
		'preserve-caught-error': 'error',
		'require-yield': 'error',
		'sort-vars': 'error',
		'import/no-duplicates': 'error',
		'import/no-cycle': 'error',
		'max-file-length/max-file-length': ['error', { utf16: 7_000 }],
		/**
		 * `smart` rather than `always` is deliberate: it allows `== null` and
		 * `!= null`, which match both `null` and `undefined`.
		 */
		eqeqeq: ['error', 'smart'],
		yoda: ['error', 'never', { onlyEquality: true }],
		'typescript/await-thenable': 'error',
		'typescript/ban-ts-comment': 'error',
		'typescript/no-duplicate-enum-values': 'error',
		'typescript/no-empty-object-type': 'off',
		'typescript/no-explicit-any': 'error',
		'typescript/no-extra-non-null-assertion': 'error',
		'typescript/no-floating-promises': 'error',
		'typescript/no-inferrable-types': 'error',
		'typescript/no-misused-new': 'error',
		'typescript/no-misused-promises': 'error',
		'typescript/no-namespace': 'error',
		'typescript/no-non-null-asserted-optional-chain': 'error',
		'typescript/no-non-null-assertion': 'error',
		'typescript/no-require-imports': 'error',
		'typescript/no-this-alias': 'error',
		'typescript/no-unnecessary-type-constraint': 'error',
		'typescript/no-unsafe-argument': 'off',
		'typescript/no-unsafe-assignment': 'off',
		'typescript/no-unsafe-call': 'off',
		'typescript/no-unsafe-declaration-merging': 'error',
		'typescript/no-unsafe-function-type': 'error',
		'typescript/no-unsafe-member-access': 'off',
		'typescript/no-unsafe-return': 'off',
		'typescript/prefer-as-const': 'error',
		'typescript/prefer-namespace-keyword': 'error',
		'typescript/triple-slash-reference': 'error',
		'use-isnan': 'error',
		'valid-typeof': 'error',
	},
}

export default lintConfig
