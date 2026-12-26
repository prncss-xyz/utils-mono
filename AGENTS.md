React

To write Storybook stories, always use Next Story Format (NSF).

Code and reviews follow [CODING_STANDARDS.md](CODING_STANDARDS.md).

Lint with `pnpm lint [paths]`, then format with `vp fmt [paths]`. `pnpm lint` formats, then fixes what it can in a single lint run, then runs knip twice (as usual and with `--production`) and jscpd over the whole project, and prints every remaining diagnostic, with coaching text for the rules that have a guide (see [packages/config/README.md](packages/config/README.md)). Knip and jscpd run only through `pnpm lint`. The final `vp fmt` formats code changed by lint fixes.

Pack a package with `pnpm pack`: it resolves the `catalog:` dependency specs that `npm pack` copies into the tarball unresolved.

UI work in `apps/web` follows the Astryx rules in [apps/web/AGENTS.md](apps/web/AGENTS.md).

In the store runtime (`packages/react-utils/src/store/store/`), do not handle exceptions thrown by user-supplied functions (getters, setters, `onMount`, effects, cleanups, subscriber callbacks, etc.), and do not add code to keep such a throw from disrupting the process. This is deliberately left for later.

## Mutation testing the store runtime

Read [docs/mutation-testing.md](docs/mutation-testing.md) when a task changes store runtime behavior, changes any test in `packages/react-utils`, changes mutation-testing configuration, or touches a Stryker suppression, and before running Stryker or quoting mutation results. It says whether a run is required.

## Test concurrency

The root `vp test` configuration caps workers at 2, including its nested Storybook project. This keeps full runs from starving store tests of CPU and hitting the default 5000 ms timeout. Keep both worker limits aligned: Vitest requires projects in the same execution group to use the same limit. Build `@prncss-xyz/react-utils` before a full run when its distribution files are absent.
