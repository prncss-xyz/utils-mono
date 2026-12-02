import { AppShell } from '@astryxdesign/core/AppShell'
import { Heading } from '@astryxdesign/core/Heading'
import { Link } from '@astryxdesign/core/Link'
import { Section } from '@astryxdesign/core/Section'
import { VStack } from '@astryxdesign/core/VStack'

import { RouterLink } from '@/components/RouterLink'
import { appMessages as messages } from '@/messages'

export default function HomePage() {
	return (
		<AppShell contentPadding={0} height='auto' variant='wash'>
			<VStack gap={0}>
				<Section variant='transparent' padding={10}>
					<Heading level={1} type='display-1' textWrap='balance'>
						{messages.homeTitle}
					</Heading>
				</Section>
				<Section variant='section' padding={10} dividers={['top']}>
					<VStack>
						<Link as={RouterLink} href='/store' isStandalone>
							{messages.storeTitle}
						</Link>
						<Link as={RouterLink} href='/dialog' isStandalone>
							{messages.dialogTitle}
						</Link>
						<Link as={RouterLink} href='/multisteps' isStandalone>
							{messages.multistepsTitle}
						</Link>
						<Link as={RouterLink} href='/scope' isStandalone>
							{messages.scopeTitle}
						</Link>
						<Link as={RouterLink} href='/timer' isStandalone>
							{messages.timerTitle}
						</Link>
					</VStack>
				</Section>
			</VStack>
		</AppShell>
	)
}
