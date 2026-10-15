import {appendFile, mkdtemp, readdir, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRunEvent} from '../../../../types/flows.js'

import {createOutputCollector, createRunOutputs, extractOutputs, type OutputRecord} from './webhooks.output.service.js'

const NAME = 'Random product description'

function result(
  sequence: number,
  name: string | undefined,
  out: unknown,
  typename = 'ContentFlowRunActionResultEvent',
): FlowRunEvent {
  return {
    __typename: typename,
    createdDate: '',
    eventId: `event-${sequence}`,
    inMessages: name === undefined ? undefined : JSON.stringify({in: {name}}),
    outMessages: JSON.stringify(out),
    sequence,
  }
}

const jsonOut = (value: unknown) => [
  {data: {content: JSON.stringify(value), contentType: 'application/json'}, port: 'out'},
]

const record = (runId: string, name = NAME, data: unknown = runId, ref = `line ${runId}`): OutputRecord => ({
  correlationId: `id-${runId}`,
  data,
  name,
  ref,
  runId,
})

const runs = (count: number) =>
  Array.from({length: count}, (_, index) => ({correlationId: `id-${index}`, ref: `line ${index}`, runId: `run-${index}`}))

const eventsForRuns = (runIds: string[]) => new Map(runIds.map((id) => [id, [result(1, NAME, jsonOut(id))]]))

const fakeCollector = () => ({collect: vi.fn(async (records: OutputRecord[]) => records.length), path: 'out'})

describe('webhooks output service', () => {
describe('extractOutputs', () => {
  it('parses the JSON content sent to the out port of the event named by the input', () => {
    const events = [result(1, 'Other', jsonOut('ignored')), result(2, NAME, jsonOut('# The 3p Fulfilled Snowboard'))]

    expect(extractOutputs(events, [NAME])).toEqual([{data: '# The 3p Fulfilled Snowboard', name: NAME}])
  })

  it('keeps only the last event that matches each name', () => {
    const events = [result(3, NAME, jsonOut({v: 'later'})), result(1, NAME, jsonOut({v: 'earlier'})), result(2, 'B', jsonOut(1))]

    expect(extractOutputs(events, [NAME, 'B', 'missing'])).toEqual([
      {data: {v: 'later'}, name: NAME},
      {data: 1, name: 'B'},
    ])
  })

  it('keeps CSV content as text', () => {
    const csv = [{data: {content: 'a,b\n1,2', contentType: 'text/csv; charset=utf-8'}, port: 'out'}]

    expect(extractOutputs([result(1, NAME, csv)], [NAME])).toEqual([{data: 'a,b\n1,2', name: NAME}])
  })

  it('keeps JSON content that does not parse as text', () => {
    const out = [{data: {content: 'not json', contentType: 'application/json'}, port: 'out'}]

    expect(extractOutputs([result(1, NAME, out)], [NAME])).toEqual([{data: 'not json', name: NAME}])
  })

  it('drops other content types, other ports and content that is not text', () => {
    const out = [
      {data: {content: 'plain', contentType: 'text/plain'}, port: 'out'},
      {data: {content: JSON.stringify(1), contentType: 'application/json'}, port: 'cards'},
      {data: {content: {a: 1}, contentType: 'application/json'}, port: 'out'},
      {data: {product: {id: 1}}, port: 'out'},
    ]

    expect(extractOutputs([result(1, NAME, out)], [NAME])).toEqual([])
  })

  it('matches by the name of the input, not the type of the action, as in a real output-json run', () => {
    const text = '# The 3p Fulfilled Snowboard'
    const events: FlowRunEvent[] = [
      {
        __typename: 'ContentFlowRunActionInvokeEvent',
        createdDate: '',
        eventId: 'e9',
        messages: JSON.stringify({in: {data: text, name: NAME}}),
        sequence: 9,
      },
      {
        __typename: 'ContentFlowRunActionResultEvent',
        createdDate: '',
        eventId: 'e10',
        inMessages: JSON.stringify({in: {data: text, name: NAME}}),
        outMessages: JSON.stringify([
          {data: {content: JSON.stringify(JSON.stringify(text)), contentType: 'application/json'}, port: 'out'},
        ]),
        sequence: 10,
      },
      {__typename: 'ContentFlowRunStatusChangedEvent', createdDate: '', eventId: 'e11', sequence: 11},
    ]

    expect(extractOutputs(events, [NAME])).toEqual([{data: JSON.stringify(text), name: NAME}])
    expect(extractOutputs(events, ['output-json'])).toEqual([])
  })

  it('ignores events that are not results, or have no readable input name or output', () => {
    const events = [
      result(1, NAME, jsonOut(1), 'ContentFlowRunActionInvokeEvent'),
      result(2, undefined, jsonOut(1)),
      {...result(3, NAME, jsonOut(1)), outMessages: undefined},
      {...result(4, NAME, jsonOut(1)), outMessages: 'not json'},
      {...result(5, NAME, jsonOut(1)), inMessages: 'not json'},
    ]

    expect(extractOutputs(events, [NAME])).toEqual([])
  })
})

describe('createOutputCollector', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'trigger-output-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('appends each record as a line of output.jsonl for a JSONL input', async () => {
    const collector = await createOutputCollector({kind: 'jsonl', runDir: dir})

    expect(await collector.collect([record('1')])).toBe(1)
    expect(await collector.collect([record('2')])).toBe(1)

    expect(collector.path).toBe(path.join(dir, 'output.jsonl'))
    expect(await readFile(collector.path, 'utf8')).toBe(
      '{"correlationId":"id-1","data":"1","name":"Random product description","ref":"line 1","runId":"1"}\n' +
        '{"correlationId":"id-2","data":"2","name":"Random product description","ref":"line 2","runId":"2"}\n',
    )
  })

  it('does not write a run and name that an earlier session already collected', async () => {
    await (await createOutputCollector({kind: 'jsonl', runDir: dir})).collect([record('1')])
    await appendFile(path.join(dir, 'output.jsonl'), 'not json\n')

    const resumed = await createOutputCollector({kind: 'jsonl', runDir: dir})

    expect(await resumed.collect([record('1'), record('1', 'B'), record('2')])).toBe(2)
    expect(await resumed.collect([record('2')])).toBe(0)
    expect((await readFile(resumed.path, 'utf8')).trim().split('\n')).toHaveLength(4)
  })

  it('writes a file of the same name in an output folder for each file of a folder input', async () => {
    const collector = await createOutputCollector({kind: 'folder', runDir: dir})

    expect(await collector.collect([record('1', NAME, 'one', 'a.json')])).toBe(1)
    expect(await collector.collect([record('2', NAME, 'two', 'b.json')])).toBe(1)

    expect(collector.path).toBe(path.join(dir, 'output'))
    expect(await readdir(collector.path)).toEqual(['a.json', 'b.json'])
    expect(JSON.parse(await readFile(path.join(collector.path, 'a.json'), 'utf8'))).toEqual([
      {correlationId: 'id-1', data: 'one', name: NAME, ref: 'a.json', runId: '1'},
    ])
  })

  it('keeps the record of each collected name in the file of its source file', async () => {
    const collector = await createOutputCollector({kind: 'folder', runDir: dir})

    await collector.collect([record('1', NAME, 'one', 'a.json'), record('1', 'B', 'two', 'a.json')])

    const records = JSON.parse(await readFile(path.join(collector.path, 'a.json'), 'utf8')) as OutputRecord[]
    expect(records.map(({data, name}) => [name, data])).toEqual([
      [NAME, 'one'],
      ['B', 'two'],
    ])
  })

  it('does not write a folder output again that an earlier session already collected', async () => {
    await (await createOutputCollector({kind: 'folder', runDir: dir})).collect([record('1', NAME, 'one', 'a.json')])

    const resumed = await createOutputCollector({kind: 'folder', runDir: dir})

    expect(await resumed.collect([record('1', NAME, 'one', 'a.json'), record('1', 'B', 'two', 'a.json')])).toBe(1)
    expect(await resumed.collect([record('1', 'B', 'two', 'a.json')])).toBe(0)
    expect(JSON.parse(await readFile(path.join(resumed.path, 'a.json'), 'utf8'))).toHaveLength(2)
  })

  it('creates nothing until there is something to write', async () => {
    await createOutputCollector({kind: 'folder', runDir: dir})
    await createOutputCollector({kind: 'jsonl', runDir: dir})

    expect(await readdir(dir)).toEqual([])
  })
})

describe('createRunOutputs', () => {
  it('reads the events of the runs in batches and collects a record per output found', async () => {
    const sink = fakeCollector()
    const fetchEvents = vi.fn(async (runIds: string[]) => eventsForRuns(runIds))

    const outputs = createRunOutputs({collector: sink, fetchEvents, names: [NAME]})
    const summary = await outputs.collect(runs(6))

    expect(fetchEvents.mock.calls.map(([ids]) => ids.length)).toEqual([5, 1])
    expect(summary).toEqual({collected: 6, missing: 0})
    expect(sink.collect.mock.calls[0][0]).toEqual([
      {correlationId: 'id-0', data: 'run-0', name: NAME, ref: 'line 0', runId: 'run-0'},
    ])
  })

  it('counts a run with no matching event as missing', async () => {
    const summary = await createRunOutputs({
      collector: fakeCollector(),
      fetchEvents: async () => new Map([['run-0', [result(1, 'Other', jsonOut(1))]]]),
      names: [NAME],
    }).collect(runs(2))

    expect(summary).toEqual({collected: 0, missing: 2})
  })

  it('reports a failed read as missing runs instead of throwing, and carries on with later batches', async () => {
    const fetchEvents = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockImplementation(async (ids: string[]) => eventsForRuns(ids))

    const summary = await createRunOutputs({collector: fakeCollector(), fetchEvents, names: [NAME]}).collect(runs(6))

    expect(summary).toEqual({collected: 1, error: 'boom', missing: 5})
  })

  it('exposes the path of the collector', async () => {
    const outputs = createRunOutputs({collector: fakeCollector(), fetchEvents: async () => new Map(), names: [NAME]})

    expect(outputs.path).toBe('out')
  })
})
})
