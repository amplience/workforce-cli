import {vi} from 'vitest'

import type {ImporterTransport, ImportOutcome} from '../importer.js'

import {buildExistingIndex} from '../engine.js'

export function ctx<E>(index: ReturnType<typeof buildExistingIndex<E>>) {
  return {
    cache: new Map<string, ImportOutcome>(),
    dryRun: false,
    idMap: new Map<string, string>(),
    importAmbiguous: new Set<string>(),
    index,
  }
}

export function noopTransport<E extends {id: string}, C, U>(): ImporterTransport<E, C, U> {
  return {create: vi.fn(), list: vi.fn(async () => []), update: vi.fn()}
}
