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

## Coaching lint

`src/coach/check.ts` is a dependency-free script, run by Node's native type stripping, that wraps the lint step:

```sh
pnpm lint [paths]  # lint with fixes, then print coaching text
vp fmt [paths]     # then format
```

This is the blessed way to lint the repo. Lint goes first, so code changed by lint fixes also gets formatted. The script runs `vp lint --fix` once and prints every diagnostic exactly as `vp lint -f agent` does. For each rule that has a guide in `src/coach/coaching/<plugin>/<rule>.md`, it prints the guide once, under a header with the occurrence count, before the occurrences. It exits 1 if any diagnostic remains, warnings included, 2 if `vp` fails or prints something that is not JSON, and 0 otherwise. It does not format. The script and the guides are not published.

## Attribution

The coaching lint builds on [habit-hooks](https://github.com/habit-hooks/habit-hooks):

- The idea of printing coaching text alongside lint diagnostics comes from [habit-hooks](https://github.com/habit-hooks/habit-hooks).
- The coaching guides in `src/coach/coaching/`.
