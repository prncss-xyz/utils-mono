import { spawnSync } from 'node:child_process'

/** The package that provides `vp`, which formats and runs Oxlint. */
export const vitePlusPackage = 'vite-plus'

/** The outcome of one spawned command. */
export type Run = Readonly<
	Pick<ReturnType<typeof exec>, 'error' | 'status' | 'stderr' | 'stdout'>
>

/**
 * Runs the command, then its arguments, to completion in the working
 * directory and captures its output.
 */
export function exec([command, ...args]: readonly [string, ...string[]]) {
	return spawnSync(command, args, {
		encoding: 'utf8',
		maxBuffer: Infinity,
		shell: process.platform === 'win32',
	})
}

/** The text that explains a failed run: its spawn error, then its output. */
export function describeFailure({ error, stderr, stdout }: Run) {
	return `${error ?? ''}${stdout ?? ''}${stderr ?? ''}`
}
