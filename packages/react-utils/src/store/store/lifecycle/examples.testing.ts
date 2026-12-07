import type { Value } from '../utils.testing'
import { scenario } from './scenario.testing'

/**
 * Shrunk case: n3 is mounted without `onMount` and gains n2 when P0 flips,
 * while the newly subscribed n5 reads n3; n2 must mount before n5.
 */
export const mountOrderExample: Value<typeof scenario> = {
	graph: {
		primitives: [{ initial: 0, effect: true, mount: false }],
		derived: [
			{
				a: 0,
				b: 0,
				c: 0,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 0,
				c: 1,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 2,
				c: 1,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 3,
				b: 1,
				c: 0,
				modulus: 3,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 4,
				c: 1,
				modulus: 2,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 2,
				b: 1,
				c: 1,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 0,
				c: 5,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'subscribe', node: 3 },
		{ type: 'write', primitive: 0, value: 3 },
		{ type: 'yield' },
		{ type: 'subscribe', node: 5 },
		{ type: 'write', primitive: 0, value: 0 },
		{ type: 'yield' },
	],
}

/**
 * Stored release-order graph: P1 relinks n3 and n5 away from n2. Leaf
 * observers hold their direct value nodes, while n2 follows current value reachability.
 */
export const disposeOrderExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 1, effect: false, mount: false },
			{ initial: 1, effect: false, mount: false },
		],
		derived: [
			{
				a: 1,
				b: 0,
				c: 0,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 1,
				c: 2,
				modulus: 3,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 2,
				b: 1,
				c: 3,
				modulus: 2,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 3,
				c: 0,
				modulus: 3,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 1,
				c: 2,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 6,
				b: 1,
				c: 0,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 5,
				b: 6,
				c: 0,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'subscribe', node: 8 },
		{ type: 'write', primitive: 0, value: 0 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 1 },
		{ type: 'yield' },
		{ type: 'write', primitive: 0, value: 1 },
		{ type: 'yield' },
	],
}

/**
 * Shrunk case: n2 stays mounted without a consumer after P1 is rewritten.
 */
export const danglingMountExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 3, effect: false, mount: true },
			{ initial: 2, effect: false, mount: false },
		],
		derived: [
			{
				a: 1,
				b: 0,
				c: 0,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 2,
				c: 0,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 0,
				c: 0,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 4,
				b: 0,
				c: 1,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 1,
				c: 3,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 5,
				b: 6,
				c: 4,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 5,
				b: 1,
				c: 6,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'subscribe', node: 7 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 2 },
		{ type: 'yield' },
	],
}

/**
 * Shrunk case: n2 is unmounted while n6 still reads it after P0 and P1 are
 * written in one flush.
 */
export const unmountOrderExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 0, effect: true, mount: true },
			{ initial: 3, effect: false, mount: false },
			{ initial: 1, effect: false, mount: true },
		],
		derived: [
			{
				a: 0,
				b: 2,
				c: 1,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 0,
				c: 2,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 3,
				b: 4,
				c: 1,
				modulus: 2,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 3,
				c: 4,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 3,
				b: 2,
				c: 2,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 5,
				c: 6,
				modulus: 2,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 6,
				c: 5,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'subscribe', node: 8 },
		{ type: 'yield' },
		{ type: 'write', primitive: 0, value: 1 },
		{ type: 'write', primitive: 1, value: 2 },
		{ type: 'yield' },
	],
}

/**
 * Stored late-linked-owner graph: n2 must lose its last reference when the
 * current value graph no longer reaches it, even while a leaf observer stays live.
 */
export const lateLinkedOwnerExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 0, effect: false, mount: false },
			{ initial: 1, effect: false, mount: false },
		],
		derived: [
			{
				a: 0,
				b: 0,
				c: 1,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 0,
				c: 2,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 3,
				b: 1,
				c: 1,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 1,
				b: 3,
				c: 0,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'subscribe', node: 3 },
		{ type: 'subscribe', node: 5 },
		{ type: 'subscribe', node: 4 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 1 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'yield' },
	],
}

/**
 * Stored late-linked-reader graph: n4 links n3 while its leaf observer does
 * not rerun. Resources below n3 follow the current value graph, without an
 * observer accumulating transitive ownership.
 */
export const lateLinkedReaderExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 1, effect: false, mount: true },
			{ initial: 0, effect: false, mount: false },
			{ initial: 3, effect: false, mount: true },
		],
		derived: [
			{
				a: 1,
				b: 2,
				c: 0,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 1,
				b: 2,
				c: 3,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 2,
				b: 4,
				c: 4,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 0,
				b: 1,
				c: 4,
				modulus: 3,
				effect: false,
				mount: false,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'write', primitive: 2, value: 1 },
		{ type: 'subscribe', node: 4 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 1 },
		{ type: 'yield' },
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'yield' },
	],
}

/**
 * Shrunk case: when P0 flips, n3 drops n2 and n5 drops n4 in one flush, so
 * both teardowns are deferred; n4 read n2 through n3 before the flush and must
 * be torn down first.
 */
export const deferredTeardownOrderExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 0, effect: false, mount: true },
			{ initial: 3, effect: true, mount: false },
		],
		derived: [
			{
				a: 1,
				b: 0,
				c: 1,
				modulus: 2,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 0,
				c: 2,
				modulus: 3,
				effect: true,
				mount: true,
				inlined: false,
			},
			{
				a: 3,
				b: 1,
				c: 2,
				modulus: 2,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 3,
				b: 3,
				c: 4,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'write', primitive: 1, value: 0 },
		{ type: 'write', primitive: 0, value: 2 },
		{ type: 'subscribe', node: 5 },
		{ type: 'yield' },
		{ type: 'write', primitive: 0, value: 3 },
		{ type: 'yield' },
	],
}

/**
 * Shrunk case: when P0 flips, n2 drops P1, while the inlined effect n5 moves
 * from reading n3 alone to reading n3 and n4, which reads P1; P1 must stay
 * mounted across the flush.
 */
export const effectConsumerExample: Value<typeof scenario> = {
	graph: {
		primitives: [
			{ initial: 3, effect: false, mount: false },
			{ initial: 1, effect: false, mount: true },
		],
		derived: [
			{
				a: 0,
				b: 0,
				c: 1,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 2,
				b: 0,
				c: 2,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 3,
				b: 1,
				c: 2,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
			{
				a: 3,
				b: 4,
				c: 3,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: true,
			},
		],
	},
	operations: [
		{ type: 'subscribe', node: 5 },
		{ type: 'yield' },
		{ type: 'write', primitive: 0, value: 0 },
		{ type: 'yield' },
	],
}

/**
 * Shrunk case: once P0 flips, n7 reaches n1 through n2, and n7 is subscribed
 * again while still stale; disposing the effect that read n1 must not unmount
 * n1, since subscribing reads n7 and so links n1 at once.
 */
export const resubscribedReaderExample: Value<typeof scenario> = {
	graph: {
		primitives: [{ initial: 0, effect: false, mount: true }],
		derived: [
			{
				a: 0,
				b: 0,
				c: 0,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 0,
				b: 0,
				c: 1,
				modulus: 3,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 2,
				b: 2,
				c: 1,
				modulus: 2,
				effect: false,
				mount: true,
				inlined: false,
			},
			{
				a: 0,
				b: 0,
				c: 0,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: true,
			},
			{
				a: 0,
				b: 1,
				c: 2,
				modulus: 2,
				effect: true,
				mount: false,
				inlined: false,
			},
			{
				a: 0,
				b: 2,
				c: 1,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: true,
			},
			{
				a: 3,
				b: 6,
				c: 1,
				modulus: 2,
				effect: false,
				mount: false,
				inlined: false,
			},
		],
	},
	operations: [
		{ type: 'subscribe', node: 7 },
		{ type: 'subscribe', node: 1 },
		{ type: 'yield' },
		{ type: 'write', primitive: 0, value: 1 },
		{ type: 'subscribe', node: 7 },
		{ type: 'unsubscribe', slot: 46 },
	],
}
