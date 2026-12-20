import { createElement, type ReactElement } from 'react'
import { describe, expect, expectTypeOf, it } from 'vitest'

import { createMessageCtx, intl, plural } from './createMessageCtx'
import { configMulti, configSingle, dumper } from './createMessages'

function render(x: string): ReactElement {
	return createElement('div', null, x)
}

const getCtx = createMessageCtx({
	plural: plural(),
	number: intl('NumberFormat', {}, 'format'),
})

describe('createMessageCtx', () => {
	it('builds each context member for the locale', () => {
		const ctx = getCtx('fr')
		expect(ctx.number(1234.5)).toBe(new Intl.NumberFormat('fr').format(1234.5))
		expectTypeOf(ctx.number).toEqualTypeOf<Intl.NumberFormat['format']>()
	})
	it('selects the plural choice for the locale', () => {
		const ctx = getCtx('en')
		expect(ctx.plural(1, { one: 'carrot', other: 'carrots' })).toBe('carrot')
		expect(ctx.plural(2, { one: 'carrot', other: 'carrots' })).toBe('carrots')
	})
	it.each([
		[1, 'exact one'],
		[123, 'exact 123'],
		[NaN, 'not a number'],
	])(
		'selects the exact count for %s before the plural category',
		(count, expected) => {
			expect(
				getCtx('en').plural(count, {
					'=1': 'exact one',
					'=123': 'exact 123',
					'=NaN': 'not a number',
					one: 'one',
					other: 'other',
				}),
			).toBe(expected)
		},
	)
	it('falls back to the plural category when no exact count matches', () => {
		expect(
			getCtx('en').plural(1, { '=2': 'two', one: 'one', other: 'other' }),
		).toBe('one')
	})
	it('preserves falsy exact choices', () => {
		expect(getCtx('en').plural(0, { '=0': '', other: 'other' })).toBe('')
	})
	it('falls back to the other choice', () => {
		expect(getCtx('en').plural(1, { other: 'carrots' })).toBe('carrots')
	})
	it('infers the fallback choice type', () => {
		expectTypeOf(
			getCtx('en').plural(1, { other: 'carrots' }),
		).toEqualTypeOf<string>()
		expectTypeOf(getCtx('en').plural(1, { other: 2 })).toEqualTypeOf<number>()
		expectTypeOf(
			getCtx('en').plural<string | number>(1, { one: 'one', other: 2 }),
		).toEqualTypeOf<string | number>()
		// @ts-expect-error: The fallback must match the explicit choice type.
		getCtx('en').plural<string>(1, { other: 2 })
	})
	it('passes options to the plural rules', () => {
		const ordinal = plural({ type: 'ordinal' })('en')
		expect(ordinal(2, { two: 'second', other: 'other' })).toBe('second')
	})
})

describe('configSingle', () => {
	it('resolves messages and context', () => {
		const createMessages = configSingle('en', undefined)
		const globalMessages = createMessages(getCtx, {
			hi: 'Hi!',
			carrots: ({ plural, number }, num: number) =>
				`${number(num)} ${plural(num, { one: 'carrot', other: 'carrots' })}`,
		})
		expect(globalMessages.hi).toBe('Hi!')
		expect(globalMessages.carrots(1)).toBe('1 carrot')
		expect(globalMessages.carrots(1000)).toBe('1,000 carrots')
		expectTypeOf(globalMessages).toMatchObjectType<{
			hi: string
			carrots: (n: number) => string
		}>()

		const localMessages = createMessages(globalMessages, {
			toto: 'Toto!',
		})
		expect(localMessages.hi).toBe('Hi!')
		expect(localMessages.toto).toBe('Toto!')
		expect(localMessages.carrots(2)).toBe('2 carrots')
	})
	it('dumps messages with a dumper', () => {
		const createMessages = configSingle('en', dumper())
		const globalMessages = createMessages(getCtx, {
			hi: 'Hi!',
			carrots: ({ plural, number }, num: number) =>
				`${number(num)} ${plural(num, { one: 'carrot', other: 'carrots' })}`,
		})
		expect(globalMessages.hi).toBe('["en","hi"]')
		expect(globalMessages.carrots(3)).toBe('["en","carrots",3]')
		expectTypeOf(globalMessages).toMatchObjectType<{
			hi: string
			carrots: (n: number) => string
		}>()

		const localMessages = createMessages(globalMessages, {
			toto: 'Toto!',
		})
		expect(localMessages.hi).toBe('["en","hi"]')
		expect(localMessages.toto).toBe('["en","toto"]')
	})
	it('dumps messages with a custom dump function', () => {
		const createMessages = configSingle(
			'en',
			dumper((...args) => args.join('/')),
		)
		const messages = createMessages(getCtx, {
			hi: 'Hi!',
			greet: (_, name: string) => `Hi ${name}!`,
		})
		expect(messages.hi).toBe('en/hi')
		expect(messages.greet('Ada')).toBe('en/greet/Ada')
	})
})

describe('configMulti', () => {
	it('resolves messages per locale', () => {
		const createMessages = configMulti(['en', 'fr'], undefined)
		const globalMessages = createMessages(getCtx, {
			en: {
				hi: 'Hi!',
				div: () => render('toto'),
			},
			fr: {
				hi: 'Allô!',
				div: () => render('toto'),
			},
		})
		expect(globalMessages('en').hi).toBe('Hi!')
		expect(globalMessages('fr').hi).toBe('Allô!')
		expect(globalMessages('en')).toBe(globalMessages('en'))
		const localMessages = createMessages(globalMessages, {
			en: {
				bye: 'Bye!',
			},
			fr: {
				bye: 'Adieux mon amour!',
			},
		})
		expect(localMessages('fr').hi).toBe('Allô!')
		expect(localMessages('fr').bye).toBe('Adieux mon amour!')
		expectTypeOf(localMessages('en')).toMatchObjectType<{
			hi: string
			bye: string
			div: () => ReactElement
		}>()
	})
	it('dumps messages with a dumper', () => {
		const createMessages = configMulti(['en', 'fr'], dumper())
		const globalMessages = createMessages(getCtx, {
			en: {
				hi: 'Hi!',
				div: () => render('toto'),
			},
			fr: {
				hi: 'Allô!',
				div: () => render('toto'),
			},
		})
		expect(globalMessages('en').hi).toBe('["en","hi"]')
		expect(globalMessages('fr').hi).toBe('["fr","hi"]')
		const localMessages = createMessages(globalMessages, {
			en: {
				bye: 'Bye!',
			},
			fr: {
				bye: 'Adieux mon amour!',
			},
		})
		expectTypeOf(localMessages('en')).toMatchObjectType<{
			hi: string
			bye: string
			div: () => ReactElement
		}>()
		expect(localMessages('en').hi).toBe('["en","hi"]')
		expect(localMessages('fr').bye).toBe('["fr","bye"]')
	})
	it('requires messages for every locale', () => {
		const createMessages = configMulti(['en', 'fr'], undefined)
		// @ts-expect-error missing locale
		createMessages(getCtx, { en: { hi: 'Hi!' } })
	})
})
