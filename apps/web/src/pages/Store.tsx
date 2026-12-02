'use client'

import { Button, HStack, VStack } from '@astryxdesign/core'
import { AppShell } from '@astryxdesign/core/AppShell'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import {
	RESET,
	StoreProvider,
	derivedAtom,
	useAtom,
	atomFamily,
	primitiveAtom,
	effectAtom,
	useMountEffect,
} from '@prncss-xyz/react-utils'

import { appMessages, createMessages } from '@/messages'

const messages = createMessages(appMessages, {
	heading: 'Store 2',
	reset: 'reset',
})

const simple = primitiveAtom(0)

const simpleEffect = effectAtom(
	(read) => read(simple),
	(next, last) => {
		// oxlint-disable-next-line no-console
		console.log(next, last)
	},
)

const group = atomFamily((k: number) => primitiveAtom(k), { TTL: Infinity })

function Simple() {
	useMountEffect(simpleEffect)
	const [value, setValue] = useAtom(simple)
	const [value2, setValue2] = useAtom(group, value)
	return (
		<>
			<HStack gap={3}>
				{value}
				<Button label='3' onClick={() => setValue(3)} />
				<Button label='-' onClick={() => setValue((x) => x - 1)} />
				<Button label='+' onClick={() => setValue((x) => x + 1)} />
				<Button label={messages.reset} onClick={() => setValue(RESET)} />
			</HStack>
			<HStack gap={3}>
				{value2}
				<Button label='3' onClick={() => setValue2(3)} />
				<Button label='-' onClick={() => setValue2((x) => x - 1)} />
				<Button label='+' onClick={() => setValue2((x) => x + 1)} />
				<Button label={messages.reset} onClick={() => setValue2(RESET)} />
			</HStack>
		</>
	)
}

const double = derivedAtom(
	(read) => read(simple) * 2,
	(_read, write, e: number) => write(simple, Math.floor(e / 2)),
)

function Double() {
	const [value, setValue] = useAtom(double)
	return (
		<HStack gap={3}>
			{value}
			<Button label='16' onClick={() => setValue(16)} />
		</HStack>
	)
}

function Demo0() {
	return (
		<VStack gap={5}>
			<Simple />
			<Double />
		</VStack>
	)
}

function StoreDemo() {
	return (
		<StoreProvider hydrate={[[double, 4]]}>
			<Demo0 />
		</StoreProvider>
	)
}

export default function StorePage() {
	return (
		<AppShell contentPadding={0} height='auto' variant='wash'>
			<VStack gap={0}>
				<Section variant='transparent' padding={10}>
					<Heading level={1} type='display-1' textWrap='balance'>
						{messages.heading}
					</Heading>
				</Section>

				<Section variant='section' padding={10} dividers={['top']}>
					<StoreDemo />
				</Section>
			</VStack>
		</AppShell>
	)
}
