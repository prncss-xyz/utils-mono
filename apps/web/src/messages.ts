import { configSingle, dumper } from '@prncss-xyz/react-utils'

export const createMessages = configSingle(
	'en',
	import.meta.env.MODE === 'test' ? dumper() : undefined,
)

export const appMessages = createMessages(
	{},
	{
		homeTitle: 'Personal Playground',
		storeTitle: 'Store',
		dialogTitle: 'Dialog',
		multistepsTitle: 'Multisteps',
		scopeTitle: 'Scope',
		timerTitle: 'Timer',
	},
)
