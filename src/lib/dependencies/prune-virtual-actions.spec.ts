import {describe, expect, it} from 'vitest'

import {pruneVirtualActions} from './prune-virtual-actions.js'

describe('pruneVirtualActions', () => {
  it('prunes a webhook-trigger-base virtualAction to only the webhook(s) actually used', () => {
    const flow = {
      actions: [{action: 'webhook-trigger', config: {'amp:webhookId': 'used-webhook'}}],
      virtualActions: [
        {
          baseAction: 'webhook-trigger-base',
          data: {
            webhookListeners: [
              {schema: '{}', webhookId: 'used-webhook'},
              {schema: '{}', webhookId: 'unused-webhook'},
            ],
          },
          name: 'webhook-trigger',
        },
      ],
    }

    const pruned = JSON.parse(pruneVirtualActions(JSON.stringify(flow))) as typeof flow
    expect(pruned.virtualActions[0].data.webhookListeners.map((listener) => listener.webhookId)).toEqual([
      'used-webhook',
    ])
  })

  it('prunes an extension-action virtualAction to only the instance/release actually used, including the config schema', () => {
    const flow = {
      actions: [{action: 'extension-getProduct', config: {instanceId: 'used-instance'}}],
      virtualActions: [
        {
          baseAction: 'extension-action',
          config: {
            schema: {
              properties: {
                instanceId: {
                  default: 'unused-instance',
                  oneOf: [
                    {const: 'used-instance', title: 'Used'},
                    {const: 'unused-instance', title: 'Unused'},
                  ],
                },
              },
            },
          },
          data: {
            instances: [
              {id: 'used-instance', releaseId: 'used-release'},
              {id: 'unused-instance', releaseId: 'unused-release'},
            ],
            releases: [{id: 'used-release'}, {id: 'unused-release'}],
          },
          name: 'extension-getProduct',
        },
      ],
    }

    const pruned = JSON.parse(pruneVirtualActions(JSON.stringify(flow))) as typeof flow
    const [virtualAction] = pruned.virtualActions

    expect(virtualAction.data.instances.map((instance) => instance.id)).toEqual(['used-instance'])
    expect(virtualAction.data.releases.map((release) => release.id)).toEqual(['used-release'])
    expect(virtualAction.config.schema.properties.instanceId.oneOf.map((option) => option.const)).toEqual([
      'used-instance',
    ])
    expect(virtualAction.config.schema.properties.instanceId.default).toEqual('used-instance')
  })

  it('leaves virtualActions of other baseActions untouched', () => {
    const flow = {
      actions: [{action: 'template-abc', config: {}}],
      virtualActions: [{baseAction: 'content-studio-template', data: {templateId: 'abc'}, name: 'template-abc'}],
    }

    const pruned = JSON.parse(pruneVirtualActions(JSON.stringify(flow))) as typeof flow
    expect(pruned.virtualActions).toEqual(flow.virtualActions)
  })

  it('returns the input unchanged when there is no virtualActions array', () => {
    const flowJson = JSON.stringify({actions: [], edges: []})
    expect(pruneVirtualActions(flowJson)).toBe(flowJson)
  })

  it('returns the input unchanged when it is not valid JSON', () => {
    expect(pruneVirtualActions('not json')).toBe('not json')
  })
})
