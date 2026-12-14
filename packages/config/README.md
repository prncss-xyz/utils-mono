# Config

A place to store my basic configs (oxlint, oxfmt) and tooling for personal projects.

## Box generator

`gen-box` generates a StyleX `Box` component from a config module typed with `defineBoxConfig` from `@prncss-xyz/config/box`:

```ts
import { defineBoxConfig } from '@prncss-xyz/config/box'

export default defineBoxConfig({
	output: './Box.gen.tsx',
	props: {
		p: {
			type: 'token',
			file: './tokens/spaces.stylex.ts',
			export: 'spaces',
			properties: ['padding'],
		},
		wrap: { type: 'flag', style: { flexWrap: 'wrap' } },
	},
})
```

```sh
gen-box src/layouts/box.config.ts          # write the output
gen-box src/layouts/box.config.ts --check  # fail if the output is stale
```

The config module is imported by Node, which needs native TypeScript support for `.ts` configs.

## Invariant plugin

`invariantPlugin` from `@prncss-xyz/config/vite/invariant` wraps the message of every call to an imported `invariant` in an `import.meta.env.PROD` guard, so that a Vite production build drops the message. Calls are matched through scope analysis, so aliased imports are followed and shadowing bindings are left alone.

List the packages whose `invariant` export is guarded. An import matches when it resolves to a module of one of them, whether a workspace source file or a published build, so the same options serve the `vp pack` build of the library and the build of an application that uses it:

```ts
import { invariantPlugin } from '@prncss-xyz/config/vite/invariant'

export default defineConfig({
	pack: {
		plugins: [invariantPlugin({ packages: ['@prncss-xyz/react-utils'] })],
	},
})
```

In production the message argument is no longer evaluated.
