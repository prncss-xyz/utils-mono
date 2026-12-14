import { invariant } from './functions'

describe('invariant', () => {
	test('passes on a truthy condition without evaluating a lazy message', () => {
		const message = vi.fn(() => 'unused')
		invariant(1, message)
		expect(message).not.toHaveBeenCalled()
	})
	test('throws the prefix alone without a message', () => {
		expect(() => invariant(0)).toThrow(new Error('Invariant failed'))
	})
	test('prefixes a string message', () => {
		expect(() => invariant(null, 'boom')).toThrow(
			new Error('Invariant failed: boom'),
		)
	})
	test('evaluates a lazy message on failure', () => {
		expect(() => invariant(false, () => 'lazy')).toThrow(
			new Error('Invariant failed: lazy'),
		)
	})
})
