import { HStack } from '@astryxdesign/core'
import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import { toggle, useAtom, useAtomValue } from '@prncss-xyz/react-utils'

import { timerDisplayAtom } from './atoms'
import { runningAtom, timerEvents } from './atoms/timer'
import { messages } from './messages'

function TimerDisplay() {
	const timerDisplay = useAtomValue(timerDisplayAtom)
	return <Text>{timerDisplay}</Text>
}

function StartStopButton() {
	const [running, setRunning] = useAtom(runningAtom)
	return (
		<Button
			label={running ? messages.stop : messages.start}
			onClick={() => setRunning(toggle)}
		/>
	)
}

function ResetButton() {
	const [reset, setReset] = useAtom(timerEvents.reset.can)
	const running = useAtomValue(runningAtom)
	return (
		<Button
			isDisabled={!running && !reset}
			label={messages.reset}
			onClick={() => setReset()}
		/>
	)
}

export function Timer() {
	return (
		<HStack gap={4} align='center' wrap='wrap'>
			<StartStopButton />
			<TimerDisplay />
			<ResetButton />
		</HStack>
	)
}
