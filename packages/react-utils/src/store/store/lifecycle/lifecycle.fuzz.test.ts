import fc from 'fast-check'
import { it } from 'vitest'

import {
	mountOrderExample,
	disposeOrderExample,
	danglingMountExample,
	unmountOrderExample,
	lateLinkedOwnerExample,
	lateLinkedReaderExample,
	deferredTeardownOrderExample,
	effectConsumerExample,
	resubscribedReaderExample,
} from './examples.testing'
import { run, scenario } from './scenario.testing'

it('keeps effect and mount lifecycles balanced and ordered across random graphs', async () => {
	await fc.assert(
		fc.asyncProperty(scenario, ({ graph, operations }) =>
			run(graph, operations),
		),
		{
			numRuns: 1000,
			examples: [
				[mountOrderExample],
				[disposeOrderExample],
				[danglingMountExample],
				[unmountOrderExample],
				[lateLinkedOwnerExample],
				[lateLinkedReaderExample],
				[deferredTeardownOrderExample],
				[effectConsumerExample],
				[resubscribedReaderExample],
			],
		},
	)
}, 15_000)
