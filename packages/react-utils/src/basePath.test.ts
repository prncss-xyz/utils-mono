import { buildBasePath } from './basePath'

describe('buildBasePath', () => {
	it.each([
		{ env: {}, expected: '/' },
		{ env: { VITE_BASE_PATH: '' }, expected: '/' },
		{ env: { VITE_BASE_PATH: '/' }, expected: '/' },
		{ env: { VITE_BASE_PATH: '/dev' }, expected: '/dev/' },
		{ env: { VITE_BASE_PATH: '/dev/' }, expected: '/dev/' },
		{ env: { VITE_BASE_PATH: '/dev///' }, expected: '/dev/' },
	])('$env yields $expected', ({ env, expected }) => {
		expect(buildBasePath(env)).toBe(expected)
	})
})
