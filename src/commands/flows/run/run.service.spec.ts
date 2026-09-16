import {afterEach, describe, expect, it, vi} from 'vitest'

import type {RunResult} from './run.service.js'

import {parseRunRowsCsv, resolveTriggerActionId, runContentFlow, writeRunResultsCsv} from './run.service.js'

function stubFetch(response: object): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => ({
    json: async () => response,
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const sampleInput = {
  attributes: [],
  flowId: 'flow-1',
  label: '',
  tags: [],
  trigger: {actionId: 'action-1', payload: '{}', portName: 'trigger'},
}

function flowResponse(flow: unknown): object {
  return {
    data: {
      node: {
        createdDate: '',
        description: '',
        flow: JSON.stringify(flow),
        id: 'flow-1',
        label: 'Flow',
        status: 'ENABLED',
        updatedDate: '',
      },
    },
  }
}

describe('run.service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('runContentFlow', () => {
    it('returns the run id from the mutation', async () => {
      stubFetch({data: {runContentFlow: 'run-1'}})

      const result = await runContentFlow('token', sampleInput)

      expect(result).toBe('run-1')
    })

    it('sends the input as-is as the mutation variable', async () => {
      const fetchMock = stubFetch({data: {runContentFlow: 'run-1'}})

      await runContentFlow('token', sampleInput)

      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
      expect(variables).to.deep.equal({input: sampleInput})
    })

    it('throws when the API does not return a run id', async () => {
      stubFetch({data: {}})

      await expect(runContentFlow('token', sampleInput)).rejects.toThrow('The API did not return a run id')
    })
  })

  describe('resolveTriggerActionId', () => {
    it('returns the id of the webhook-trigger action', async () => {
      stubFetch(
        flowResponse({
          actions: [
            {action: 'some-other-action', id: 'other-1'},
            {action: 'webhook-trigger', id: 'trigger-1'},
          ],
        }),
      )

      const actionId = await resolveTriggerActionId('token', 'flow-1')

      expect(actionId).to.equal('trigger-1')
    })

    it('throws when the flow does not exist', async () => {
      stubFetch({data: {node: null}})

      await expect(resolveTriggerActionId('token', 'flow-1')).rejects.toThrow('Flow "flow-1" was not found')
    })

    it('throws when the flow definition is not valid JSON', async () => {
      stubFetch({
        data: {
          node: {
            createdDate: '',
            description: '',
            flow: 'not json',
            id: 'flow-1',
            label: 'Flow',
            status: 'ENABLED',
            updatedDate: '',
          },
        },
      })

      await expect(resolveTriggerActionId('token', 'flow-1')).rejects.toThrow(
        'Flow "flow-1" has an invalid flow definition',
      )
    })

    it('throws when the flow has no webhook-trigger action', async () => {
      stubFetch(flowResponse({actions: [{action: 'some-other-action', id: 'other-1'}]}))

      await expect(resolveTriggerActionId('token', 'flow-1')).rejects.toThrow(
        'Flow "flow-1" has no webhook-trigger or chat-trigger action',
      )
    })
  })

  describe('parseRunRowsCsv', () => {
    it('parses flow id, input and label columns from a header row', () => {
      const csv = 'Flow ID,Input,Label\nflow-1,"{""a"":1}",Row one\nflow-2,./payload.json,Row two\n'

      expect(parseRunRowsCsv(csv)).toEqual([
        {flowId: 'flow-1', input: '{"a":1}', label: 'Row one', row: 2},
        {flowId: 'flow-2', input: './payload.json', label: 'Row two', row: 3},
      ])
    })

    it('matches headers case-insensitively, ignoring spacing and punctuation', () => {
      const csv = 'flow id,INPUT,l a b e l\nflow-1,payload,My Label\n'

      expect(parseRunRowsCsv(csv)).toEqual([{flowId: 'flow-1', input: 'payload', label: 'My Label', row: 2}])
    })

    it('ignores extra columns', () => {
      const csv = 'Flow ID,Input,Label,Notes\nflow-1,payload,My Label,ignore me\n'

      expect(parseRunRowsCsv(csv)).toEqual([{flowId: 'flow-1', input: 'payload', label: 'My Label', row: 2}])
    })

    it('handles quoted fields containing commas and embedded newlines', () => {
      const csv = 'Flow ID,Input,Label\nflow-1,"{""a"":1,""b"":2}",Row one\nflow-2,"line one\nline two",Row two\n'

      expect(parseRunRowsCsv(csv)).toEqual([
        {flowId: 'flow-1', input: '{"a":1,"b":2}', label: 'Row one', row: 2},
        {flowId: 'flow-2', input: 'line one\nline two', label: 'Row two', row: 3},
      ])
    })

    it('throws when the Flow ID column is missing', () => {
      expect(() => parseRunRowsCsv('Input,Label\npayload,My Label\n')).toThrow(
        'The CSV must have a header row with "Flow ID", "Input" and "Label" columns',
      )
    })

    it('throws when the Input column is missing', () => {
      expect(() => parseRunRowsCsv('Flow ID,Label\nflow-1,My Label\n')).toThrow(
        'The CSV must have a header row with "Flow ID", "Input" and "Label" columns',
      )
    })

    it('throws when the Label column is missing', () => {
      expect(() => parseRunRowsCsv('Flow ID,Input\nflow-1,payload\n')).toThrow(
        'The CSV must have a header row with "Flow ID", "Input" and "Label" columns',
      )
    })

    it('returns an empty array for a header-only CSV', () => {
      expect(parseRunRowsCsv('Flow ID,Input,Label\n')).toEqual([])
    })
  })

  describe('writeRunResultsCsv', () => {
    it('writes a header and one row per result, round-tripping through the parser', () => {
      const results: RunResult[] = [
        {flowId: 'flow-1', input: 'payload', label: 'Row one', row: 2, runId: 'run-1', status: 'success'},
        {
          error: 'boom, with a comma',
          flowId: 'flow-2',
          input: '{"a":1}',
          label: 'Row two',
          row: 3,
          status: 'failed',
        },
      ]

      const csv = writeRunResultsCsv(results)
      const reparsed = parseRunRowsCsv(csv)

      expect(reparsed).toEqual([
        {flowId: 'flow-1', input: 'payload', label: 'Row one', row: 2},
        {flowId: 'flow-2', input: '{"a":1}', label: 'Row two', row: 3},
      ])
      expect(csv).toContain('"boom, with a comma"')
    })
  })
})
