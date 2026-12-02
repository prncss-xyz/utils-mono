import { configSingle } from '@prncss-xyz/react-utils'

export const createMessages = configSingle('en')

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
