import {describe, expect, it, vi} from 'vitest'

import {createMappingTransform, createReplacementTracker} from './content-transform.js'

describe('createMappingTransform', () => {
  it('applies substitutions then secrets, in that order, to a source', async () => {
    const tracker = createReplacementTracker()
    const transform = createMappingTransform(
      [{from: 'resolved', to: 'final'}],
      [{from: '{{SECRET}}', to: 'resolved'}],
      tracker,
    )

    expect(await transform('label: {{SECRET}}', {path: 'main'})).to.equal('label: final')
  })

  it('accumulates replaced and unresolved secrets across multiple sources', async () => {
    const tracker = createReplacementTracker()
    const transform = createMappingTransform([{from: '{{WORKFORCE_CLI:A}}', to: 'a'}], [], tracker)

    await transform('has {{WORKFORCE_CLI:A}}', {path: 'main'})
    await transform('has {{WORKFORCE_CLI:B}}', {entityKind: 'tone', path: 'tones'})

    expect(tracker.secrets.replaced).to.deep.equal(new Set(['{{WORKFORCE_CLI:A}}']))
    expect(tracker.secrets.unresolved).to.deep.equal(new Set(['{{WORKFORCE_CLI:B}}']))
  })

  it('accumulates replaced and unresolved substitutions across multiple sources', async () => {
    const tracker = createReplacementTracker()
    const transform = createMappingTransform([], [{from: 'tkn', to: 'tkntkn'}], tracker)

    await transform('tkn here', {path: 'main'})
    await transform('other', {entityKind: 'webhook', path: 'webhooks'})

    expect(tracker.substitutions.replaced).to.deep.equal(new Set(['tkn']))
    // "tkn" reintroduces itself via its own replacement, so it remains matchable afterwards.
    expect(tracker.substitutions.unresolved).to.deep.equal(new Set(['tkn']))
  })

  it('accumulates secrets and substitutions matched more than once across multiple sources', async () => {
    const tracker = createReplacementTracker()
    const transform = createMappingTransform(
      [{from: '{{SECRET}}', to: 'resolved'}],
      [{from: 'dup', to: 'x'}],
      tracker,
    )

    await transform('{{SECRET}} {{SECRET}}', {path: 'main'})
    await transform('dup dup', {entityKind: 'webhook', path: 'webhooks'})

    expect(tracker.secrets.multiple).to.deep.equal(new Set(['{{SECRET}}']))
    expect(tracker.substitutions.multiple).to.deep.equal(new Set(['dup']))
  })

  it('calls onSubstituted with the substituted-but-not-secret-replaced contents and source', async () => {
    const tracker = createReplacementTracker()
    const onSubstituted = vi.fn()
    const transform = createMappingTransform(
      [{from: 'resolved', to: 'final'}],
      [{from: '{{SECRET}}', to: 'resolved'}],
      tracker,
      onSubstituted,
    )

    await transform('label: {{SECRET}}', {entityKind: 'webhook', path: 'webhooks'})

    expect(onSubstituted).toHaveBeenCalledWith('label: resolved', {entityKind: 'webhook', path: 'webhooks'})
  })

  it('is a no-op when both mapping lists are empty', async () => {
    const tracker = createReplacementTracker()
    const transform = createMappingTransform([], [], tracker)

    expect(await transform('unchanged', {path: 'main'})).to.equal('unchanged')
    expect(tracker.secrets.replaced.size).to.equal(0)
    expect(tracker.substitutions.replaced.size).to.equal(0)
  })
})
