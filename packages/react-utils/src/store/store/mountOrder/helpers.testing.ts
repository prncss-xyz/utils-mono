import { primitiveAtom } from '..'

export function logUnmount(events: string[], name: string) {
	return {
		onMount: () => () => {
			events.push(name)
		},
	}
}
export function logMountCycle(events: string[]) {
	return {
		onMount: () => {
			events.push('mount')
			return () => events.push('unmount')
		},
	}
}
export function mountWriter<T>(
	target: ReturnType<typeof primitiveAtom<T>>,
	value: T,
) {
	return primitiveAtom(0, {
		onMount: (_read, write) => {
			write(target, value)
		},
	})
}
