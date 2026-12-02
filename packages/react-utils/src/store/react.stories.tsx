import { Suspense, useState } from 'react'
import { flushSync } from 'react-dom'
import { expect, waitFor } from 'storybook/test'

import preview from '../../.storybook/preview'
import { flushMicrotask } from '../utils.testing'
import {
	StoreProvider,
	useAtom,
	useAtomValue,
	useMountEffect,
	useSetAtom,
	useStore,
} from './react'
import {
	atomFamily,
	createStore,
	derivedAtom,
	effectAtom,
	primitiveAtom,
	TRANSIENT,
} from './store'

const members = atomFamily(
	(_key: string | undefined) => {
		const value = primitiveAtom('0')
		return derivedAtom(
			(read) => read(value),
			(_read, write, ...args: [amount: number, multiplier?: number]) =>
				write(value, `${args[0] * (args[1] ?? 1)} (${args.length} arguments)`),
		)
	},
	{ TTL: Infinity },
)
const trace = primitiveAtom('ready')
const zero = derivedAtom(
	() => null,
	(_read, write) => write(trace, 'zero'),
)
const rest = derivedAtom(
	() => null,
	(_read, write, label: string, ...values: number[]) =>
		write(trace, `${label}: ${values.join(',')}`),
)

function SetterProbe({ hook }: { hook: 'useSetAtom' | 'useAtom' }) {
	const [key, setKey] = useState<string | undefined>(undefined)
	const cachedSend = useSetAtom(members, key)
	const [value, resolvedSend] = useAtom(members, key)
	const send = hook === 'useSetAtom' ? cachedSend : resolvedSend
	const cachedZero = useSetAtom(zero)
	const [, resolvedZero] = useAtom(zero)
	const sendZero = hook === 'useSetAtom' ? cachedZero : resolvedZero
	const cachedRest = useSetAtom(rest)
	const [, resolvedRest] = useAtom(rest)
	const sendRest = hook === 'useSetAtom' ? cachedRest : resolvedRest
	const traceValue = useAtomValue(trace)
	return (
		<>
			<output aria-label='Family value'>{value}</output>
			<output aria-label='Trace'>{traceValue}</output>
			<button type='button' onClick={() => send(2, 3)}>
				Send multiple
			</button>
			<button type='button' onClick={() => send(4)}>
				Send omitted
			</button>
			<button type='button' onClick={() => send(5, undefined)}>
				Send undefined
			</button>
			<button
				type='button'
				onClick={() => setKey(key === undefined ? 'other' : undefined)}
			>
				Switch key
			</button>
			<button type='button' onClick={() => sendZero()}>
				Send zero
			</button>
			<button type='button' onClick={() => sendRest('rest', 1, 2, 3)}>
				Send rest
			</button>
		</>
	)
}

function SetterHarness(props: { hook: 'useSetAtom' | 'useAtom' }) {
	return (
		<StoreProvider>
			<SetterProbe {...props} />
		</StoreProvider>
	)
}

const meta = preview.meta({
	title: 'Store/Setter arguments',
	component: SetterHarness,
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole('button', { name: 'Send multiple' }))
		await expect(canvas.getByLabelText('Family value')).toHaveTextContent(
			'6 (2 arguments)',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Switch key' }))
		await expect(canvas.getByLabelText('Family value')).toHaveTextContent('0')
		await userEvent.click(canvas.getByRole('button', { name: 'Send omitted' }))
		await expect(canvas.getByLabelText('Family value')).toHaveTextContent(
			'4 (1 arguments)',
		)
		await userEvent.click(
			canvas.getByRole('button', { name: 'Send undefined' }),
		)
		await expect(canvas.getByLabelText('Family value')).toHaveTextContent(
			'5 (2 arguments)',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Switch key' }))
		await expect(canvas.getByLabelText('Family value')).toHaveTextContent(
			'6 (2 arguments)',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Send zero' }))
		await expect(canvas.getByLabelText('Trace')).toHaveTextContent('zero')
		await userEvent.click(canvas.getByRole('button', { name: 'Send rest' }))
		await expect(canvas.getByLabelText('Trace')).toHaveTextContent(
			'rest: 1,2,3',
		)
	},
})

export default meta

export const CachedSetter = meta.story({ args: { hook: 'useSetAtom' } })
export const ResolvedSetter = meta.story({ args: { hook: 'useAtom' } })

const providerCount = primitiveAtom(0)
const cachedSends = primitiveAtom(0)
const transientCommand = atomFamily(
	(_key: undefined) => {
		let sends = 0
		return derivedAtom(null, (_read, write) => write(cachedSends, ++sends))
	},
	{ TTL: TRANSIENT },
)

function ProviderProbe({ revision }: { revision: number }) {
	const [count, setCount] = useAtom(providerCount)
	const send = useSetAtom(transientCommand, undefined)
	const sends = useAtomValue(cachedSends)
	return (
		<>
			<output aria-label='Provider count'>{count}</output>
			<output aria-label='Cached sends'>{sends}</output>
			<output aria-label='Provider revision'>{revision}</output>
			<button type='button' onClick={() => setCount((value) => value + 1)}>
				Increment
			</button>
			<button type='button' onClick={() => send()}>
				Send cached
			</button>
		</>
	)
}

function ProviderHarness() {
	const [revision, setRevision] = useState(0)
	const [initial, setInitial] = useState(10)
	const [key, setKey] = useState(0)
	return (
		<>
			<button type='button' onClick={() => setRevision((value) => value + 1)}>
				Render provider
			</button>
			<button type='button' onClick={() => setInitial(20)}>
				Change hydration
			</button>
			<button type='button' onClick={() => setKey((value) => value + 1)}>
				Remount provider
			</button>
			<StoreProvider key={key} hydrate={[[providerCount, initial]]}>
				<ProviderProbe revision={revision} />
			</StoreProvider>
		</>
	)
}

export const ProviderLifetime = meta.story({
	render: () => <ProviderHarness />,
	play: async ({ canvas, userEvent }) => {
		await expect(canvas.getByLabelText('Provider count')).toHaveTextContent(
			'10',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Increment' }))
		await expect(canvas.getByLabelText('Provider count')).toHaveTextContent(
			'11',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Send cached' }))
		await expect(canvas.getByLabelText('Cached sends')).toHaveTextContent('1')
		await userEvent.click(
			canvas.getByRole('button', { name: 'Render provider' }),
		)
		await expect(canvas.getByLabelText('Provider revision')).toHaveTextContent(
			'1',
		)
		await expect(canvas.getByLabelText('Provider count')).toHaveTextContent(
			'11',
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Send cached' }))
		await expect(canvas.getByLabelText('Cached sends')).toHaveTextContent('2')
		await userEvent.click(
			canvas.getByRole('button', { name: 'Change hydration' }),
		)
		await expect(canvas.getByLabelText('Provider count')).toHaveTextContent(
			'11',
		)
		await userEvent.click(
			canvas.getByRole('button', { name: 'Remount provider' }),
		)
		await expect(canvas.getByLabelText('Provider count')).toHaveTextContent(
			'20',
		)
		await expect(canvas.getByLabelText('Cached sends')).toHaveTextContent('0')
		await userEvent.click(canvas.getByRole('button', { name: 'Send cached' }))
		await expect(canvas.getByLabelText('Cached sends')).toHaveTextContent('1')
	},
})

const sharedCount = primitiveAtom(0)

function createServiceFixture() {
	return { service: createStore(), replacement: createStore() }
}

let serviceFixture = createServiceFixture()

function SharedStoreProbe() {
	const store = useStore()
	const [count, setCount] = useAtom(sharedCount)
	const [settled, setSettled] = useState<number | undefined>(undefined)
	return (
		<>
			<output aria-label='Shared count'>{count}</output>
			<output aria-label='Context store'>
				{store === serviceFixture.service ? 'service' : 'other'}
			</output>
			<output aria-label='Settled count'>{settled ?? 'none'}</output>
			<button type='button' onClick={() => setCount((value) => value + 1)}>
				Increment shared
			</button>
			<button
				type='button'
				onClick={() => {
					store.send(sharedCount, 10)
					void store.settled().then(() => setSettled(store.peek(sharedCount)))
				}}
			>
				Send and settle
			</button>
		</>
	)
}

function SharedStoreHarness() {
	const [replaced, setReplaced] = useState(false)
	return (
		<>
			<button type='button' onClick={() => setReplaced(true)}>
				Replace store
			</button>
			<StoreProvider
				store={replaced ? serviceFixture.replacement : serviceFixture.service}
			>
				<SharedStoreProbe />
			</StoreProvider>
		</>
	)
}

export const SharedStore = meta.story({
	beforeEach: () => {
		serviceFixture = createServiceFixture()
	},
	render: () => <SharedStoreHarness />,
	play: async ({ canvas, userEvent }) => {
		const { service } = serviceFixture
		await expect(canvas.getByLabelText('Context store')).toHaveTextContent(
			'service',
		)
		await expect(canvas.getByLabelText('Shared count')).toHaveTextContent('0')
		service.send(sharedCount, 5)
		await waitFor(() =>
			expect(canvas.getByLabelText('Shared count')).toHaveTextContent('5'),
		)
		await userEvent.click(
			canvas.getByRole('button', { name: 'Increment shared' }),
		)
		await waitFor(() => expect(service.peek(sharedCount)).toBe(6))
		await userEvent.click(
			canvas.getByRole('button', { name: 'Send and settle' }),
		)
		await waitFor(() =>
			expect(canvas.getByLabelText('Settled count')).toHaveTextContent('10'),
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Replace store' }))
		await expect(canvas.getByLabelText('Context store')).toHaveTextContent(
			'service',
		)
		await expect(canvas.getByLabelText('Shared count')).toHaveTextContent('10')
	},
})

const expiring = atomFamily((_key: string) => primitiveAtom('initial'))

function ExpiringWriter() {
	const [renders, setRenders] = useState(0)
	const send = useSetAtom(expiring, 'a')
	return (
		<>
			<output aria-label='Writer renders'>{renders}</output>
			<button type='button' onClick={() => setRenders((value) => value + 1)}>
				Rerender writer
			</button>
			<button type='button' onClick={() => send('first')}>
				Write first
			</button>
			<button type='button' onClick={() => send('second')}>
				Write second
			</button>
		</>
	)
}

function ExpiringReader() {
	return <output aria-label='Reader'>{useAtomValue(expiring, 'a')}</output>
}

function ExpiringHarness() {
	const [mounted, setMounted] = useState(true)
	return (
		<StoreProvider>
			<ExpiringWriter />
			<button type='button' onClick={() => setMounted((value) => !value)}>
				Toggle reader
			</button>
			{mounted && <ExpiringReader />}
		</StoreProvider>
	)
}

export const WriterAcrossEviction = meta.story({
	render: () => <ExpiringHarness />,
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole('button', { name: 'Write first' }))
		await expect(canvas.getByLabelText('Reader')).toHaveTextContent('first')
		await userEvent.click(canvas.getByRole('button', { name: 'Toggle reader' }))
		await flushMicrotask()
		await userEvent.click(
			canvas.getByRole('button', { name: 'Rerender writer' }),
		)
		await expect(canvas.getByLabelText('Writer renders')).toHaveTextContent('1')
		await userEvent.click(canvas.getByRole('button', { name: 'Write second' }))
		await userEvent.click(canvas.getByRole('button', { name: 'Toggle reader' }))
		await expect(canvas.getByLabelText('Reader')).toHaveTextContent('second')
	},
})

function createFirstRenderFixture() {
	let generations = 0
	return {
		family: atomFamily((_key: string) => primitiveAtom(() => ++generations)),
		generations: () => generations,
		ready: false,
		pending: undefined as Promise<void> | undefined,
	}
}

let firstRenderFixture = createFirstRenderFixture()

function FirstRenderReader() {
	const value = useAtomValue(firstRenderFixture.family, 'a')
	if (!firstRenderFixture.ready) {
		firstRenderFixture.pending ??= Promise.resolve().then(() => {
			firstRenderFixture.ready = true
		})
		throw firstRenderFixture.pending
	}
	return <output aria-label='Live generation'>{value}</output>
}

export const EvictionBeforeSubscription = meta.story({
	beforeEach: () => {
		firstRenderFixture = createFirstRenderFixture()
	},
	render: () => (
		<StoreProvider>
			<Suspense fallback={null}>
				<FirstRenderReader />
			</Suspense>
		</StoreProvider>
	),
	play: async ({ canvas }) => {
		const output = await canvas.findByLabelText('Live generation')
		await expect(firstRenderFixture.generations()).toBeGreaterThanOrEqual(2)
		await expect(output).toHaveTextContent(
			String(firstRenderFixture.generations()),
		)
	},
})

let effectEvents: string[] = []
const hookSource = primitiveAtom(0)
const hookEffect = effectAtom((read) => {
	const value = read(hookSource)
	effectEvents.push(`run ${value}`)
	return () => {
		effectEvents.push(`cleanup ${value}`)
	}
})

function EffectProbe() {
	useMountEffect(hookEffect)
	return <output aria-label='Effect mounted'>mounted</output>
}

function EffectHarness() {
	const [shown, setShown] = useState(true)
	const send = useSetAtom(hookSource)
	return (
		<>
			<button type='button' onClick={() => setShown((value) => !value)}>
				Toggle effect
			</button>
			<button type='button' onClick={() => send((value) => value + 1)}>
				Update effect
			</button>
			{shown && <EffectProbe />}
		</>
	)
}

export const EffectLifetime = meta.story({
	beforeEach: () => {
		effectEvents = []
	},
	render: () => (
		<StoreProvider>
			<EffectHarness />
		</StoreProvider>
	),
	play: async ({ canvas, userEvent }) => {
		await canvas.findByLabelText('Effect mounted')
		await waitFor(() => expect(effectEvents).toEqual(['run 0']))
		await userEvent.click(canvas.getByRole('button', { name: 'Update effect' }))
		await waitFor(() =>
			expect(effectEvents).toEqual(['run 0', 'cleanup 0', 'run 1']),
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Toggle effect' }))
		await waitFor(() =>
			expect(effectEvents).toEqual([
				'run 0',
				'cleanup 0',
				'run 1',
				'cleanup 1',
			]),
		)
		await userEvent.click(canvas.getByRole('button', { name: 'Update effect' }))
		await userEvent.click(canvas.getByRole('button', { name: 'Toggle effect' }))
		await waitFor(() =>
			expect(effectEvents).toEqual([
				'run 0',
				'cleanup 0',
				'run 1',
				'cleanup 1',
				'run 2',
			]),
		)
	},
})

const observed = primitiveAtom(0)

function RenderBetweenWritesProbe() {
	const store = useStore()
	const value = useAtomValue(observed)
	const [renders, setRenders] = useState(0)
	return (
		<>
			<output aria-label='Observed value'>{value}</output>
			<output aria-label='Probe renders'>{renders}</output>
			<button
				type='button'
				onClick={() => {
					store.send(observed, 1)
					flushSync(() => setRenders((count) => count + 1))
					store.send(observed, 0)
				}}
			>
				Render between writes
			</button>
		</>
	)
}

export const RenderBetweenWrites = meta.story({
	render: () => (
		<StoreProvider>
			<RenderBetweenWritesProbe />
		</StoreProvider>
	),
	play: async ({ canvas, userEvent }) => {
		await expect(canvas.getByLabelText('Observed value')).toHaveTextContent('0')
		await userEvent.click(
			canvas.getByRole('button', { name: 'Render between writes' }),
		)
		await flushMicrotask()
		await expect(canvas.getByLabelText('Probe renders')).toHaveTextContent('1')
		await expect(canvas.getByLabelText('Observed value')).toHaveTextContent('0')
	},
})
