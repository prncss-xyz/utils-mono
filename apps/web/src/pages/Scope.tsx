'use client'

import { AppShell } from '@astryxdesign/core/AppShell'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { ScopeLike } from '@prncss-xyz/react-utils'
import {
	derivedScope,
	primitiveScope,
	RootScope,
	useScope,
} from '@prncss-xyz/react-utils'

import { appMessages, createMessages } from '@/messages'

const messages = createMessages(appMessages, {
	intro:
		'Two direct scopes, one nested override, and one derived scope. Open the browser console to see every mount and unmount.',
	outerScope: 'Outer scope',
	nestedScope: 'Nested scope',
	place: 'Place',
	color: 'Color',
	inheritedColor: 'Color inherited from outer',
	derived: 'Derived',
	description: (_, color: string, place: string) =>
		`${color} in the ${place} scope`,
	scopeValue: (_, label: string, value: string) => `${label}: ${value}`,
})

function logLifecycle(name: string) {
	return (value: string) => {
		// oxlint-disable-next-line no-console
		console.log(`[scope] mount ${name}:`, value)
		return () => {
			// oxlint-disable-next-line no-console
			console.log(`[scope] unmount ${name}:`, value)
		}
	}
}

const PlaceScope = primitiveScope<string>(logLifecycle('place'))
const ColorScope = primitiveScope<string>(logLifecycle('color'))

const descriptionScope = derivedScope(
	(read) => messages.description(read(ColorScope), read(PlaceScope)),
	logLifecycle('description (derived)'),
)

function ScopeValue({
	label,
	scope,
}: {
	label: string
	scope: ScopeLike<string>
}) {
	const value = useScope(scope)

	return <Text>{messages.scopeValue(label, value)}</Text>
}

function ScopeDemo() {
	return (
		<RootScope>
			<PlaceScope value='outer'>
				<ColorScope value='blue'>
					<VStack gap={6}>
						<Card padding={6} variant='muted'>
							<VStack gap={3}>
								<Heading level={2}>{messages.outerScope}</Heading>
								<ScopeValue label={messages.place} scope={PlaceScope} />
								<ScopeValue label={messages.color} scope={ColorScope} />
								<ScopeValue label={messages.derived} scope={descriptionScope} />
							</VStack>
						</Card>
						<PlaceScope value='inner'>
							<Card padding={6}>
								<VStack gap={3}>
									<Heading level={2}>{messages.nestedScope}</Heading>
									<ScopeValue label={messages.place} scope={PlaceScope} />
									<ScopeValue
										label={messages.inheritedColor}
										scope={ColorScope}
									/>
									<ScopeValue
										label={messages.derived}
										scope={descriptionScope}
									/>
								</VStack>
							</Card>
						</PlaceScope>
					</VStack>
				</ColorScope>
			</PlaceScope>
		</RootScope>
	)
}

export default function ScopePage() {
	return (
		<AppShell contentPadding={0} height='auto' variant='wash'>
			<VStack gap={0}>
				<Section variant='transparent' padding={10}>
					<VStack gap={3}>
						<Heading level={1} type='display-1' textWrap='balance'>
							{messages.scopeTitle}
						</Heading>
						<Text color='secondary'>{messages.intro}</Text>
					</VStack>
				</Section>

				<Section variant='section' padding={10} dividers={['top']}>
					<ScopeDemo />
				</Section>
			</VStack>
		</AppShell>
	)
}
