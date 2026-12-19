import type * as extAsync from './extension/asyncComponents'
import type * as extCapabilities from './extension/capabilities'
import type * as extFeatures from './extension/features'
import type * as extRuntime from './extension/runtime'
import type * as extStorage from './extension/storage'
import type * as extSync from './extension/sync'
import type * as webAsync from './web/asyncComponents'
import type * as webCapabilities from './web/capabilities'
import type * as webFeatures from './web/features'
import type * as webRuntime from './web/runtime'
import type * as webStorage from './web/storage'
import type * as webSync from './web/sync'

type AssertExactKeys<A, B> = [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [
  never,
  never,
]
  ? true
  : false

type AssertBidirectional<A, B> = [A] extends [B]
  ? [B] extends [A]
    ? AssertExactKeys<A, B>
    : false
  : false

type AssertTrue<T extends true> = T

export type PlatformContracts = [
  AssertTrue<AssertBidirectional<typeof webCapabilities, typeof extCapabilities>>,
  AssertTrue<AssertBidirectional<typeof webStorage, typeof extStorage>>,
  AssertTrue<AssertBidirectional<typeof webRuntime, typeof extRuntime>>,
  AssertTrue<AssertBidirectional<typeof webFeatures, typeof extFeatures>>,
  AssertTrue<AssertBidirectional<typeof webSync, typeof extSync>>,
  AssertTrue<AssertBidirectional<typeof webAsync, typeof extAsync>>,
]
