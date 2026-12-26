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

`coach` formats and lints files, and checks the project for dead code and duplicated code, then prints each remaining diagnostic with a guide written for the AI agent that fixes the code:

```sh
coach [paths]
```

Run it at the project root, with the tools it uses installed where you run it: it finds them from the working directory. It spawns `vp`, `knip` and `jscpd` by name from the `PATH`, which pnpm scripts, `npx` and `vp staged` set up. With no paths it checks the working directory; with paths it checks only those, except for knip and jscpd, which always check the whole project. Paths that neither `vp` nor Oxlint handle, such as images, are skipped without error, so `coach` can replace `vp check --fix` in a staged-file step:

```ts [vite.config.ts]
export default defineConfig({
	staged: { '*': 'coach' },
})
```

### Tools

`coach` runs a tool only when the nearest `package.json`, at or above the working directory, declares its package in `dependencies`, `devDependencies`, `optionalDependencies` or `peerDependencies`. A tool that is not declared is skipped without a mention.

| Package     | Tools it enables                                                 |
| ----------- | ---------------------------------------------------------------- |
| `vite-plus` | `vp fmt`, then Oxlint, through `vp lint --fix`                   |
| `knip`      | knip, run as usual and again with `--production`, combined below |
| `jscpd`     | jscpd 5.4.4 or later, which finds duplicated code                |

All are optional peer dependencies of this package. A tool declared but missing from the `PATH` is an error, not a skip.

The tools run in this order: `vp fmt`, Oxlint with fixes, then knip, then jscpd, which therefore see the code after the lint fixes. Lint fixes are not formatted again.

#### Knip

Knip always runs twice from the working directory, with your own knip configuration and its cache in `node_modules/.cache/knip` and `node_modules/.cache/knip-prod`: as usual, then with `--production`. `coach` never runs knip with `--fix`, and does not filter its results by `paths`: a commit can be blocked by an issue in a file it did not touch.

The two runs are combined as habit-hooks does. The regular run is authoritative for every issue type. The production run contributes only `files`, `exports`, `types`, `nsExports`, `nsTypes`, `enumMembers` and `namespaceMembers`, dropping what the regular run reports too. What remains is _test-only dead code_: code reached only from tests, reported under the code `knip(production:<issueType>)` with its own guide. A knip exit status of 0 or 1 is normal; a spawn error, another status or unreadable JSON is a failure.

Every knip issue type is reported, as `knip(<issueType>)`, such as `knip(exports)`; types without a guide print without coaching text. Knip's JSON has no severity, so knip diagnostics have the severity `error`, and an issue type you set to `warn` is still reported and still gives exit status 1. Issues that have no position, such as unused files and dependencies, print as `file: severity code: message`.

| Knip issue types                                              | Guide                 |
| ------------------------------------------------------------- | --------------------- |
| `files`                                                       | `unused-file`         |
| `exports`, `types`, `nsExports`, `nsTypes`                    | `unused-export`       |
| `dependencies`, `devDependencies`                             | `unused-dependency`   |
| `enumMembers`, `namespaceMembers`                             | `unused-member`       |
| the production types above, as `knip(production:<issueType>)` | `test-only-dead-code` |

#### Jscpd

jscpd always checks the whole project from the working directory, whatever `paths` are given, and never fixes anything: a commit can be blocked by duplicates in files it did not touch.

It finds your configuration as it does on its own: `.jscpd.json`, then `.config/jscpd.json`, then `.config/.jscpd.json`, then the `jscpd` section of `package.json`, all in the working directory, whichever comes first. A configuration found there is used as is and replaces every built-in default, including the threshold and the ignore patterns: one that sets no `threshold` never reports duplicates. jscpd resolves its relative paths against the working directory, those of a file in `.config/` included. `coach` only takes over the report: it replaces `reporters`, `output` and `reportName`.

These problems in your configuration fail the run, even when jscpd itself would go on:

- a file it cannot read or parse, although jscpd then tries the next one in the order above;
- a value it reports as invalid, such as one of the wrong type, or a nested section with an unknown field;
- a configuration that is a list, which jscpd reads without a word.

An unknown top-level field does not fail the run: jscpd ignores it, with a warning that `coach` does not print. Neither does a value jscpd passes over in silence or with only a warning, such as a `maxSize` it cannot read.

Without a configuration, `coach` passes the equivalent of this one, which you can copy as a starting point:

```json [.jscpd.json]
{
	"threshold": 5,
	"ignore": [
		"**/node_modules/**",
		"**/dist/**",
		"**/build/**",
		"**/coverage/**",
		"**/storybook-static/**",
		"**/*.gen.*",
		"**/*.generated.*",
		"**/*.min.*",
		"**/npm-shrinkwrap.json",
		"**/package-lock.json",
		"**/pnpm-lock.yaml"
	]
}
```

Everything else is jscpd's own default: every format it supports is scanned, documentation, tests and configuration included, and the files `.gitignore` names are left out in a git repository. One difference: jscpd matches the ignore patterns of a configuration against absolute paths unless it is given a path on the command line, so in a project below a directory named `dist` or `build`, the copy above ignores everything.

The threshold is the highest percentage of duplicated lines allowed in the project, compared by jscpd without rounding: a project exactly at the threshold passes, within the precision of its floating-point arithmetic. At or below it, no duplicate is reported. Above it, every pair jscpd lists is, as one diagnostic with the code `duplicated-code` and the severity `error`, positioned at the first occurrence, with the ranges of both in the message. jscpd lists every duplicated pair unless your configuration narrows the list: with `newOnly`, for one, only the new ones. A run over the threshold that lists no pair is a failure of the tool.

```
src/a.ts:1:1: error duplicated-code: 1:1-9:2 is duplicated at src/b.ts:3:1-11:2
```

An exceeded threshold is the only jscpd failure reported as diagnostics. Any other is a failure of the tool, even when the threshold is exceeded too: a problem in the configuration, a report that cannot be read, or another check of your configuration, such as `failOnEmpty`, `failOnNewClones` or `exitCode` (which jscpd applies only when the threshold is not exceeded).

| jscpd code        | Guide             |
| ----------------- | ----------------- |
| `duplicated-code` | `duplicated-code` |

### Output and exit status

`coach` prints every remaining diagnostic as `file:line:column: severity code: message help: help`. Diagnostics that share a guide come first: the guide is printed once, under a header naming it with the occurrence count, above those diagnostics.

Exit status:

- 0: no diagnostic remains.
- 1: a diagnostic remains, warnings included.
- 2: a tool failed, its report could not be read, or coach encountered an error, with the reason printed to stderr.
- 3: none of the tools is declared, so nothing was checked.

In this repository, `pnpm lint [paths]` runs it from source, and is how knip and jscpd run: the `verify` task runs `lint` before its other tasks, and the `ci` task runs `check` first, so CI fails on committed code that is unformatted or has fixable lint errors, then `lint`, then its other tasks.

### Guides

Guides live in `src/coach/coaching/<guide>.md`, one flat directory shipped with the package. A guide is named for the problem it addresses, not for any linter's rule code. Each linter has a mapper in `src/coach/` that holds a table from its codes to guide names; a code missing from the table gets no guide.

To add a guide:

1. Write `src/coach/coaching/<guide>.md`.
2. Add the codes it covers to each linter's mapper table. For Oxlint, that is the table in `src/coach/oxlint.ts`, and the code is the `plugin(rule)` shown in the diagnostic, such as `eslint(no-unused-vars)`. For knip, it is the table in `src/coach/knip.ts`, and the code is `knip(<issueType>)`. For jscpd, it is the table in `src/coach/jscpd.ts`, whose only code is `duplicated-code`.

Several codes, from one linter or several, may share a guide: `import(no-duplicates)` and `eslint(no-duplicate-imports)` both map to `no-duplicate-imports`. A test checks that every guide a table names exists and that every guide is named by some table.

To support another linter, write a mapper implementing `Linter` from `src/coach/core.ts` (the package that gates it, its guide table, and a `run` that spawns it and returns diagnostics or a failure) and register it in `src/coach/linters.ts`.

## Attribution

The coaching lint builds on [habit-hooks](https://github.com/habit-hooks/habit-hooks):

- The idea of printing coaching text alongside lint diagnostics comes from [habit-hooks](https://github.com/habit-hooks/habit-hooks).
- The coaching guides in `src/coach/coaching/`.
