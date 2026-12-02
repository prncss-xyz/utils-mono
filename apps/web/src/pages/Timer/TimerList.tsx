import {
	Button,
	Dialog,
	DialogHeader,
	HStack,
	Text,
	TextInput,
	VStack,
} from '@astryxdesign/core'
import {
	isoAssert,
	useAtom,
	useAtomValue,
	useDialog,
	useSetAtom,
} from '@prncss-xyz/react-utils'
import { useState } from 'react'

import { activeAtom, removeTimerAtom, updateDurationAtom } from './atoms'
import { formatTime } from './atoms/formatTime'
import { activeListAtom, allListEvents } from './atoms/list'
import { messages } from './messages'

function EditDuration({ id, close }: { id: string; close: () => void }) {
	const { items } = useAtomValue(activeListAtom)
	const item = items.find((item) => item.id === id)
	isoAssert(item, 'The item to edit must exist')
	const [duration, setDuration] = useState(() => String(item.duration))
	const update = useSetAtom(updateDurationAtom)
	const value = Number(duration)
	const valid = duration.trim() !== '' && Number.isFinite(value) && value >= 0

	return (
		<Dialog isOpen purpose='form' onOpenChange={close}>
			<VStack gap={4}>
				<DialogHeader title={messages.editDuration} onOpenChange={close} />
				<TextInput
					label={messages.durationMs}
					value={duration}
					onChange={setDuration}
				/>
				<HStack gap={2} hAlign='end'>
					<Button label={messages.cancel} variant='secondary' onClick={close} />
					<Button
						label={messages.confirm}
						variant='primary'
						isDisabled={!valid}
						onClick={() => {
							update({ target: id, duration: value })
							close()
						}}
					/>
				</HStack>
			</VStack>
		</Dialog>
	)
}

function TimerItem({ id, duration }: { id: string; duration: number }) {
	const clone = useSetAtom(allListEvents.clone)
	const [activeItem, activate] = useAtom(activeAtom)
	const active = activeItem.id === id
	const remove = useSetAtom(removeTimerAtom)
	const openDialog = useDialog()

	return (
		<HStack
			as='li'
			gap={3}
			padding={3}
			align='center'
			wrap='wrap'
			style={{
				backgroundColor: active ? 'var(--color-accent-muted)' : undefined,
			}}
		>
			<Button
				size='sm'
				label={active ? messages.active : messages.activate}
				isDisabled={active}
				onClick={() => activate(id)}
			/>
			<Text>{formatTime(duration)}</Text>
			<Button size='sm' label={messages.remove} onClick={() => remove(id)} />
			<Button
				size='sm'
				label={messages.clone}
				onClick={() => clone({ source: id })}
			/>
			<Button
				size='sm'
				label={messages.edit}
				onClick={() => openDialog(EditDuration, { id })}
			/>
		</HStack>
	)
}

export function TimerList() {
	const { items } = useAtomValue(activeListAtom)

	return (
		<VStack
			as='ul'
			gap={1}
			aria-label={messages.timers}
			style={{ listStyle: 'none', margin: 0, padding: 0 }}
		>
			{items.map(({ id, duration }) => (
				<TimerItem key={id} id={id} duration={duration} />
			))}
		</VStack>
	)
}
