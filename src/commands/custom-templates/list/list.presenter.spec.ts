import {beforeEach, describe, expect, it} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderCustomTemplates} from './list.presenter.js'

const hubTemplate: CustomTemplate = {
  category: 'General Purpose',
  cmsHub: {id: 'hub-123', label: 'Hub label', name: 'hub-name'},
  configuration: {inputFields: [], instructions: null},
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'A hub-specific template',
  id: 'tmpl-1',
  imageUrl: null,
  inputSchema: {},
  label: 'My Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

const globalTemplate: CustomTemplate = {
  ...hubTemplate,
  cmsHub: null,
  defaultModel: null,
  id: 'tmpl-2',
  label: 'Global Template',
}

describe('renderCustomTemplates', () => {
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    return () => {
      process.env.COLUMNS = originalColumns
    }
  })

  it('renders a message when there are no templates', () => {
    expect(renderCustomTemplates([], 'hub-123')).toEqual('No custom templates found.')
  })

  it('renders templates with hub and global scope', () => {
    expect(renderCustomTemplates([hubTemplate, globalTemplate], 'hub-123')).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬──────────────────┬────────┬──────────────────┬──────────────────────────┐
        │             ID             │         Label          │     Category     │ Scope  │      Model       │         Created          │
        ├────────────────────────────┼────────────────────────┼──────────────────┼────────┼──────────────────┼──────────────────────────┤
        │ tmpl-1                     │ My Template            │ General Purpose  │ Hub    │ GPT              │ 2026-01-01T00:00:00.000Z │
        ├────────────────────────────┼────────────────────────┼──────────────────┼────────┼──────────────────┼──────────────────────────┤
        │ tmpl-2                     │ Global Template        │ General Purpose  │ Global │                  │ 2026-01-01T00:00:00.000Z │
        └────────────────────────────┴────────────────────────┴──────────────────┴────────┴──────────────────┴──────────────────────────┘"
    `)
  })
})
