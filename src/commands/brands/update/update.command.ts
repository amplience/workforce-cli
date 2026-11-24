import {Flags} from '@oclif/core'

import type {Brand, BrandRuleSubstitution, BrandValue} from '../../../types/brands.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {BRAND_LOCALES, fetchBrands, parseBrandFile, updateBrand} from '../brands.service.js'
import {renderUpdatedBrand} from './update.presenter.js'

/** The fields that can be overridden on an existing brand. */
type BrandOverrides = {
  brandName?: string
  brandRuleExclusions?: string[]
  brandRuleSubstitutions?: BrandRuleSubstitution[]
  brandValues?: BrandValue[]
  label?: string
  locale?: string
  tone?: string
}

type ResolvedUpdate = {
  id: string
  overrides: BrandOverrides
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class BrandsUpdate extends BaseCommandWithProfile<typeof BrandsUpdate> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description = 'Update a brand on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --locale en_US`,
    `<%= config.bin %> <%= command.id %> --file ./brand.json`,
  ]
  static flags = {
    'brand-name': Flags.string({description: 'The new brand name of the brand.'}),
    file: Flags.string({
      description:
        'Path to a brand JSON file (as produced by "brands list --json" or "brands export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['brand-name', 'id', 'label', 'locale', 'tone'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the brand to update.'}),
    label: Flags.string({description: 'The new label of the brand.'}),
    locale: Flags.string({description: 'The new locale of the brand.', options: [...BRAND_LOCALES]}),
    tone: Flags.string({description: 'The new tone of voice id to assign.'}),
  }
  static state = 'deprecated'

  async run(): Promise<Brand> {
    const {id, overrides} = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const {hubId, token} = this.profile

    // Brands are fetched in one non-paginated request; match the target by id.
    const existing = (await this.withProgress('Loading brand...', () => fetchBrands(token, hubId))).find(
      (brand) => brand.id === id,
    )

    if (existing === undefined) {
      return this.error(`Brand "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update brand "${existing.label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    // The API requires every field, so merge the overrides onto the existing brand.
    const updated = await this.withProgress('Updating brand...', () =>
      updateBrand(token, {
        brandName: overrides.brandName ?? existing.brandName ?? undefined,
        brandRuleExclusions: overrides.brandRuleExclusions ?? existing.brandRuleExclusions,
        brandRuleSubstitutions: overrides.brandRuleSubstitutions ?? existing.brandRuleSubstitutions,
        brandValues: overrides.brandValues ?? existing.brandValues,
        id: existing.id,
        label: overrides.label ?? existing.label,
        locale: overrides.locale ?? existing.locale,
        tone: overrides.tone ?? existing.tone?.id ?? undefined,
      }),
    )

    this.log(renderUpdatedBrand(updated))

    return updated
  }

  /** Whether at least one updatable field is present in the overrides. */
  private hasUpdate(overrides: BrandOverrides): boolean {
    return (
      overrides.label !== undefined ||
      overrides.brandName !== undefined ||
      overrides.locale !== undefined ||
      overrides.tone !== undefined ||
      overrides.brandValues !== undefined ||
      overrides.brandRuleExclusions !== undefined ||
      overrides.brandRuleSubstitutions !== undefined
    )
  }

  /**
   * Interactively prompt for each updatable scalar field, treating a blank
   * answer as "leave unchanged". The list fields are not prompted for; use
   * `--file` to change them.
   */
  private async promptForFields(): Promise<BrandOverrides> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const brandName = blankToUndefined(await input({message: 'Brand name'}))
    const locale = blankToUndefined(await input({message: `Locale (${BRAND_LOCALES.join(', ')})`}))
    const tone = blankToUndefined(await input({message: 'Tone of voice id'}))

    return {brandName, label, locale, tone}
  }

  /**
   * Resolve the brand id and overrides from the `--file` flag. The value may
   * point at a brand file or contain the raw JSON directly. Only `id` is
   * mandatory; at least one updatable property must also be present.
   */
  private async resolveFromFile(): Promise<ResolvedUpdate> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsed: unknown
    try {
      parsed = JSON.parse(value ?? '')
    } catch {
      return this.error(`Brand data from ${source} is not valid JSON`)
    }

    const fields = parseBrandFile(parsed)

    if (fields.id === undefined) {
      return this.error(`Brand data from ${source} must contain an "id" string property`)
    }

    const overrides: BrandOverrides = {
      brandName: fields.brandName,
      brandRuleExclusions: fields.brandRuleExclusions,
      brandRuleSubstitutions: fields.brandRuleSubstitutions,
      brandValues: fields.brandValues,
      label: fields.label,
      locale: fields.locale,
      tone: fields.toneId,
    }

    if (!this.hasUpdate(overrides)) {
      return this.error(
        `Brand data from ${source} must contain "id" and at least one updatable property (label, brandName, locale, tone, brandValues, brandRuleExclusions or brandRuleSubstitutions)`,
      )
    }

    return {id: fields.id, overrides}
  }

  /**
   * Resolve the brand id and overrides from the individual flags. Only `id` is
   * mandatory (prompted for when omitted); at least one updatable field must be
   * supplied so the user can update any subset without providing them all.
   */
  private async resolveFromFlags(): Promise<ResolvedUpdate> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Brand ID'}),
      required: true,
    })

    let overrides: BrandOverrides = {
      brandName: this.flags['brand-name'],
      label: this.flags.label,
      locale: this.flags.locale,
      tone: this.flags.tone,
    }

    if (!this.hasUpdate(overrides) && this.isInteractive()) {
      overrides = await this.promptForFields()
    }

    if (!this.hasUpdate(overrides)) {
      this.error('Provide at least one field to update: --label, --brand-name, --locale or --tone')
    }

    return {id, overrides}
  }
}
