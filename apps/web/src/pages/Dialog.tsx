'use client'

import { AlertDialog, Button, useToast } from '@astryxdesign/core'
import { AppShell } from '@astryxdesign/core/AppShell'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { VStack } from '@astryxdesign/core/VStack'
import { useDialog } from '@prncss-xyz/react-utils'

import { appMessages, createMessages } from '@/messages'

const messages = createMessages(appMessages, {
	alertTitle: 'title',
	greeting: 'Coucou',
	reply: 'Hello from coucou2',
	open: 'open',
	next: 'coucou2',
	toast: 'toast',
	bye: 'bye',
})

type DialogProps<Payload> = {
	message: string
	close: (
		result: { type: 'close' } | { type: 'accept'; payload: Payload },
	) => void
}

function Coucou2({ message, close }: DialogProps<string>) {
	return (
		<AlertDialog
			isOpen
			actionLabel={messages.toast}
			title={messages.alertTitle}
			description={message}
			onOpenChange={() => close({ type: 'close' })}
			onAction={() => close({ type: 'accept', payload: messages.bye })}
		/>
	)
}

function Coucou({ message, close }: DialogProps<string>) {
	return (
		<AlertDialog
			isOpen
			actionLabel={messages.next}
			title={messages.alertTitle}
			description={message}
			onOpenChange={() => close({ type: 'close' })}
			onAction={() => close({ type: 'accept', payload: messages.reply })}
		/>
	)
}

function Inner() {
	const call = useDialog()
	const toast = useToast()
	return (
		<Button
			label={messages.open}
			onClick={() =>
				call(Coucou, { message: messages.greeting }, (result) => {
					if (result.type === 'accept') {
						call(Coucou2, { message: result.payload }, (result) => {
							if (result.type === 'accept') toast({ body: result.payload })
						})
					}
				})
			}
		/>
	)
}

function Dialog() {
	return <Inner />
}

export default function DialogPage() {
	return (
		<AppShell contentPadding={0} height='auto' variant='wash'>
			<VStack gap={0}>
				<Section variant='transparent' padding={10}>
					<Heading level={1} type='display-1' textWrap='balance'>
						{messages.dialogTitle}
					</Heading>
				</Section>

				<Section variant='section' padding={10} dividers={['top']}>
					<Dialog />
				</Section>
			</VStack>
		</AppShell>
	)
}
