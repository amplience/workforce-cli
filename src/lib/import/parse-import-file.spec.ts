import {describe, expect, it} from 'vitest'

import {parseImportFile} from './parse-import-file.js'

type Entry = {name: string}

function toEntry(parsed: unknown, location: string): Entry {
  const data = parsed as {name?: unknown}
  if (typeof data?.name !== 'string') {
    throw new TypeError(`${location} must contain a "name" string property`)
  }

  return {name: data.name}
}

const arrayTypeError = 'File must contain a JSON array of entries'

describe('parseImportFile', () => {
  it('parses a JSON array', () => {
    const result = parseImportFile('[{"name":"a"},{"name":"b"}]', toEntry, {arrayTypeError})
    expect(result).toEqual([{name: 'a'}, {name: 'b'}])
  })

  it('parses newline-delimited JSON', () => {
    const result = parseImportFile('{"name":"a"}\n{"name":"b"}\n', toEntry, {arrayTypeError})
    expect(result).toEqual([{name: 'a'}, {name: 'b'}])
  })

  it('ignores blank lines in NDJSON', () => {
    const result = parseImportFile('{"name":"a"}\n\n   \n{"name":"b"}', toEntry, {arrayTypeError})
    expect(result).toEqual([{name: 'a'}, {name: 'b'}])
  })

  it('throws when a JSON array is malformed', () => {
    expect(() => parseImportFile('[oops', toEntry, {arrayTypeError})).toThrow('File is not valid JSON')
  })

  it('throws with the line number when an NDJSON line is malformed', () => {
    expect(() => parseImportFile('{"name":"a"}\noops', toEntry, {arrayTypeError})).toThrow('Line 2 is not valid JSON')
  })

  it('propagates validation errors from toEntry with the array location', () => {
    expect(() => parseImportFile('[{"nope":1}]', toEntry, {arrayTypeError})).toThrow(
      'Item 1 must contain a "name" string property',
    )
  })

  it('propagates validation errors from toEntry with the line location', () => {
    expect(() => parseImportFile('{"name":"a"}\n{"nope":1}', toEntry, {arrayTypeError})).toThrow(
      'Line 2 must contain a "name" string property',
    )
  })
})
