import {Flags} from '@oclif/core'

import type {Brand, BrandRuleSubstitution, BrandValue} from '../../../types/brands.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {BRAND_LOCALES, createBrand, parseBrandFile} from '../brands.service.js'
import {renderCreatedBrand} from './create.presenter.js'

type ResolvedCreateFields = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  label: string
  locale: string
  tone?: string
}

export default class BrandsCreate extends BaseCommandWithProfile<typeof BrandsCreate> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description = 'Create a brand on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./brand.json`,
    `<%= config.bin %> <%= command.id %> --label "Acme Voice" --locale en_GB --brand-name "Acme"`,
  ]
  static flags = {
    'brand-name': Flags.string({description: 'The brand name of the brand.', exclusive: ['file']}),
    file: Flags.string({
      description:
        'Path to a brand JSON file (as produced by "brands list --json" or "brands export"), or the raw contents.',
      exclusive: ['brand-name', 'label', 'locale', 'tone'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    label: Flags.string({description: 'The label of the brand.', exclusive: ['file']}),
    locale: Flags.string({
      description: 'The locale of the brand.',
      exclusive: ['file'],
      options: [...BRAND_LOCALES],
    }),
    tone: Flags.string({description: 'The id of the tone of voice to assign.', exclusive: ['file']}),
  }
  static state = 'deprecated'

  async run(): Promise<Brand> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to create brand "${fields.label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const created = await this.withProgress('Creating brand...', () =>
      createBrand(this.profile.token, {
        brandName: fields.brandName,
        brandRuleExclusions: fields.brandRuleExclusions,
        brandRuleSubstitutions: fields.brandRuleSubstitutions,
        brandValues: fields.brandValues,
        cmsHubId: this.profile.hubId,
        label: fields.label,
        locale: fields.locale,
        tone: fields.tone,
      }),
    )

    this.log(renderCreatedBrand(created))

    return created
  }

  private async resolveFromFile(): Promise<ResolvedCreateFields> {
    const {source, value} = await this.resolveFlagFile('file', {required: true})

    let parsed: unknown
    try {
      parsed = JSON.parse(value ?? '')
    } catch {
      return this.error(`Brand data from ${source} is not valid JSON`)
    }

    const fields = parseBrandFile(parsed)

    if (fields.label === undefined || fields.locale === undefined) {
      return this.error(`Brand data from ${source} must contain "label" and "locale" string properties`)
    }

    return {
      brandName: fields.brandName,
      brandRuleExclusions: fields.brandRuleExclusions ?? [],
      brandRuleSubstitutions: fields.brandRuleSubstitutions ?? [],
      brandValues: fields.brandValues ?? [],
      label: fields.label,
      locale: fields.locale,
      tone: fields.toneId,
    }
  }

  /**
   * Resolve the create fields from the individual flags, prompting for any
   * required value that was omitted (or erroring under `--force`). Brands
   * created this way have no brand values, rule exclusions or rule
   * substitutions; use `--file` to supply them.
   */
  private async resolveFromFlags(): Promise<ResolvedCreateFields> {
    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({message: 'Label'}),
      required: true,
    })
    const {value: locale} = await this.resolveFlagValue('locale', {
      prompt: () => input({message: `Locale (${BRAND_LOCALES.join(', ')})`}),
      required: true,
    })

    return {
      brandName: this.flags['brand-name'],
      brandRuleExclusions: [],
      brandRuleSubstitutions: [],
      brandValues: [],
      label,
      locale,
      tone: this.flags.tone,
    }
  }
}
