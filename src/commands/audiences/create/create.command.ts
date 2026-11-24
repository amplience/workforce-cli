import {Flags} from '@oclif/core'

import type {Audience} from '../../../types/audiences.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {createAudience, parseAudienceFile} from '../audiences.service.js'
import {renderCreatedAudience} from './create.presenter.js'

type ResolvedCreateFields = {
  ageRangeMax: number
  ageRangeMin: number
  description?: string
  gender: string
  label: string
}

export default class AudiencesCreate extends BaseCommandWithProfile<typeof AudiencesCreate> {
  static deprecationOptions = {
    message: '⚠️ Audiences commands are deprecated and will be removed in a future release.',
  }
  static description = 'Create an audience on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./audience.json`,
    `<%= config.bin %> <%= command.id %> --label "Young adults" --age-range-min 18 --age-range-max 30 --gender female`,
  ]
  static flags = {
    'age-range-max': Flags.integer({description: 'The maximum age of the audience.', exclusive: ['file']}),
    'age-range-min': Flags.integer({description: 'The minimum age of the audience.', exclusive: ['file']}),
    description: Flags.string({description: 'The description of the audience.', exclusive: ['file']}),
    file: Flags.string({
      description:
        'Path to an audience JSON file (as produced by "audiences list --json" or "audiences export"), or the raw contents.',
      exclusive: ['age-range-max', 'age-range-min', 'description', 'gender', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    gender: Flags.string({description: 'The gender of the audience.', exclusive: ['file']}),
    label: Flags.string({description: 'The label of the audience.', exclusive: ['file']}),
  }
  static state = 'deprecated'

  async run(): Promise<Audience> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to create audience "${fields.label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const created = await this.withProgress('Creating audience...', () =>
      createAudience(this.profile.token, {
        ageRangeMax: fields.ageRangeMax,
        ageRangeMin: fields.ageRangeMin,
        cmsHubId: this.profile.hubId,
        description: fields.description,
        gender: fields.gender,
        label: fields.label,
      }),
    )

    this.log(renderCreatedAudience(created))

    return created
  }

  /** Parse and validate a value as a whole number, erroring with a clear message. */
  private parseInteger(raw: string, label: string): number {
    const value = Number(raw)
    if (!Number.isInteger(value)) {
      this.error(`${label} must be a whole number`)
    }

    return value
  }

  private async resolveFromFile(): Promise<ResolvedCreateFields> {
    const {source, value} = await this.resolveFlagFile('file', {required: true})

    let parsed: unknown
    try {
      parsed = JSON.parse(value ?? '')
    } catch {
      return this.error(`Audience data from ${source} is not valid JSON`)
    }

    const fields = parseAudienceFile(parsed)

    if (typeof fields.label !== 'string' || typeof fields.gender !== 'string') {
      return this.error(`Audience data from ${source} must contain "label" and "gender" string properties`)
    }

    if (!Number.isInteger(fields.ageRangeMin) || !Number.isInteger(fields.ageRangeMax)) {
      return this.error(`Audience data from ${source} must contain "ageRangeMin" and "ageRangeMax" whole numbers`)
    }

    return {
      ageRangeMax: fields.ageRangeMax as number,
      ageRangeMin: fields.ageRangeMin as number,
      description: fields.description,
      gender: fields.gender,
      label: fields.label,
    }
  }

  private async resolveFromFlags(): Promise<ResolvedCreateFields> {
    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({message: 'Label'}),
      required: true,
    })
    const ageRangeMin = await this.resolveInteger('age-range-min', 'Min age')
    const ageRangeMax = await this.resolveInteger('age-range-max', 'Max age')
    const {value: gender} = await this.resolveFlagValue('gender', {
      prompt: () => input({message: 'Gender'}),
      required: true,
    })

    return {ageRangeMax, ageRangeMin, description: this.flags.description, gender, label}
  }

  /** Resolve an integer flag, prompting for it (and validating) when omitted. */
  private async resolveInteger(flagName: string, label: string): Promise<number> {
    const {value} = await this.resolveFlagValue<number>(flagName, {
      prompt: async () => this.parseInteger(await input({message: label}), label),
      required: true,
    })

    return value
  }
}
