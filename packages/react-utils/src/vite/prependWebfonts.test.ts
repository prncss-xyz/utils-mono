import { prependWebfonts } from './prependWebfonts'

function asset(fileName: string, source: string) {
	return { type: 'asset' as const, fileName, names: [fileName], source }
}

describe('prependWebfonts', () => {
	it('prepends webfonts to CSS assets and drops the webfonts asset', () => {
		const bundle = {
			'webfonts.css': asset('webfonts.css', '@font-face{}'),
			'main.css': asset('main.css', 'body{}'),
			'main.js': { type: 'chunk' as const, fileName: 'main.js' },
		}
		prependWebfonts(bundle)
		expect(bundle).toEqual({
			'main.css': asset('main.css', '@font-face{}\nbody{}'),
			'main.js': { type: 'chunk', fileName: 'main.js' },
		})
	})

	it('leaves the bundle unchanged without a webfonts asset', () => {
		const bundle = { 'main.css': asset('main.css', 'body{}') }
		prependWebfonts(bundle)
		expect(bundle).toEqual({ 'main.css': asset('main.css', 'body{}') })
	})
})
