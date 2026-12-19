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

`coach` formats and lints files, then prints each remaining diagnostic with a guide written for the AI agent that fixes the code:

```sh
coach [paths]
```

It runs `vp` from the `PATH`, so install `vite-plus`, an optional peer dependency of this package, where you run it. With no paths it checks the working directory; with paths it checks only those. Paths that neither tool handles, such as images, are skipped without error, so `coach` can replace `vp check --fix` in a staged-file step:

```ts [vite.config.ts]
export default defineConfig({
	staged: { '*': 'coach' },
})
```

`coach` runs `vp fmt` on the paths, then each linter it knows, with fixes applied; today that is Oxlint, through `vp lint --fix`. It prints every remaining diagnostic as `file:line:column: severity code: message help: help`. Diagnostics that share a guide come first: the guide is printed once, under a header naming it with the occurrence count, above those diagnostics. Lint fixes are not formatted again.

Exit status:

- 0: no diagnostic remains.
- 1: a diagnostic remains, warnings included.
- 2: `vp fmt` failed, with its output printed, or a linter's output could not be read.

In this repository, `pnpm lint [paths]` runs it from source.

### Guides

Guides live in `src/coach/coaching/<guide>.md`, one flat directory shipped with the package. A guide is named for the problem it addresses, not for any linter's rule code. Each linter has a mapper in `src/coach/` that holds a table from its codes to guide names; a code missing from the table gets no guide.

To add a guide:

1. Write `src/coach/coaching/<guide>.md`.
2. Add the codes it covers to each linter's mapper table. For Oxlint, that is the table in `src/coach/oxlint.ts`, and the code is the `plugin(rule)` shown in the diagnostic, such as `eslint(no-unused-vars)`.

Several codes, from one linter or several, may share a guide: `import(no-duplicates)` and `eslint(no-duplicate-imports)` both map to `no-duplicate-imports`. A test checks that every guide a table names exists and that every guide is named by some table.

To support another linter, write a mapper implementing `Linter` from `src/coach/core.ts` and register it in `src/coach/linters.ts`.

## Attribution

The coaching lint builds on [habit-hooks](https://github.com/habit-hooks/habit-hooks):

- The idea of printing coaching text alongside lint diagnostics comes from [habit-hooks](https://github.com/habit-hooks/habit-hooks).
- The coaching guides in `src/coach/coaching/`.
