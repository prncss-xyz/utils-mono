import type { OxlintConfig } from 'oxlint'

import { jsxFiles } from './jsxFiles.ts'

/**
 * Shared React oxlint config, meant to be listed in `extends` after the core
 * config. The React hooks rules apply to all JS and TS files, the other
 * `react` rules and the `jsx-a11y` rules only to JSX and TSX files.
 */
const lintConfig: OxlintConfig = {
	overrides: [
		{
			files: ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'],
			plugins: ['react'],
			rules: {
				'react/exhaustive-deps': 'error',
				'react/rules-of-hooks': 'error',
			},
		},
		{
			files: jsxFiles,
			plugins: ['react', 'jsx-a11y'],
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
				'react/button-has-type': 'error',
				'react/jsx-key': 'error',
				'react/jsx-no-duplicate-props': 'error',
				'react/jsx-no-target-blank': 'error',
				'react/jsx-no-undef': 'error',
				'react/no-children-prop': 'error',
				'react/no-danger-with-children': 'error',
				'react/no-unknown-property': 'error',
				'react/void-dom-elements-no-children': 'error',
			},
		},
	],
}

export default lintConfig
