import {describe, expect, it} from 'vitest'

import type {AIModel} from '../../../types/ai-models.js'

import {renderAIModels} from './list.presenter.js'

const sampleModel: AIModel = {
  description: 'A fast general-purpose model',
  enabled: true,
  id: 'model-1',
  inputModalities: {image: true},
  label: 'Fast Model',
  lifecycle: {retirementDate: null, stage: 'GA'},
  outputModalities: {structuredOutputs: {supported: true}, text: {supported: true}},
  provider: {imageFile: null, label: 'Amplience'},
}

describe('renderAIModels', () => {
  it('renders a table of AI models', () => {
    const originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

    const output = renderAIModels([sampleModel])
    process.env.COLUMNS = originalColumns

    expect(output).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────────┬────────────┬─────────┐
        │             ID             │         Label          │    Provider    │   Stage    │ Enabled │
        ├────────────────────────────┼────────────────────────┼────────────────┼────────────┼─────────┤
        │ model-1                    │ Fast Model             │ Amplience      │ GA         │ Yes     │
        └────────────────────────────┴────────────────────────┴────────────────┴────────────┴─────────┘"
    `)
  })

  it('reports when there are no AI models', () => {
    expect(renderAIModels([])).to.equal('No AI models found.')
  })
})
