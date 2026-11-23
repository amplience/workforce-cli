import {Flags} from '@oclif/core'

import type {Audience} from '../../../types/audiences.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchAllAudiences, parseAudienceFile, updateAudience} from '../audiences.service.js'
import {renderUpdatedAudience} from './update.presenter.js'

/** The fields that can be overridden on an existing audience. */
type AudienceOverrides = {
  ageRangeMax?: number
  ageRangeMin?: number
  description?: string
  gender?: string
  label?: string
}

type ResolvedUpdate = {
  id: string
  overrides: AudienceOverrides
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class AudiencesUpdate extends BaseCommandWithProfile<typeof AudiencesUpdate> {
  static deprecationOptions = {
    message: '⚠️ Audiences commands are deprecated and will be removed in a future release.',
  }
  static description = 'Update an audience on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --age-range-min 21 --age-range-max 35`,
    `<%= config.bin %> <%= command.id %> --file ./audience.json`,
  ]
  static flags = {
    'age-range-max': Flags.integer({description: 'The new maximum age of the audience.'}),
    'age-range-min': Flags.integer({description: 'The new minimum age of the audience.'}),
    description: Flags.string({description: 'The new description of the audience.'}),
    file: Flags.string({
      description:
        'Path to an audience JSON file (as produced by "audiences list --json" or "audiences export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['age-range-max', 'age-range-min', 'description', 'gender', 'id', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    gender: Flags.string({description: 'The new gender of the audience.'}),
    id: Flags.string({description: 'The id of the audience to update.'}),
    label: Flags.string({description: 'The new label of the audience.'}),
  }
  static state = 'deprecated'

  async run(): Promise<Audience> {
    const {id, overrides} = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const {hubId, token} = this.profile

    // No "get audience by id" query exists, so fetch all audiences and match by id.
    const existing = (await this.withProgress('Loading audience...', () => fetchAllAudiences(token, hubId))).find(
      (audience) => audience.id === id,
    )

    if (existing === undefined) {
      return this.error(`Audience "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update audience "${existing.label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    // The API requires every field, so merge the overrides onto the existing audience.
    const updated = await this.withProgress('Updating audience...', () =>
      updateAudience(token, {
        ageRangeMax: overrides.ageRangeMax ?? existing.ageRangeMax,
        ageRangeMin: overrides.ageRangeMin ?? existing.ageRangeMin,
        description: overrides.description ?? existing.description ?? undefined,
        gender: overrides.gender ?? existing.gender,
        id: existing.id,
        label: overrides.label ?? existing.label,
      }),
    )

    this.log(renderUpdatedAudience(updated))

    return updated
  }

  /** Whether at least one updatable field is present in the overrides. */
  private hasUpdate(overrides: AudienceOverrides): boolean {
    return (
      overrides.label !== undefined ||
      overrides.gender !== undefined ||
      overrides.description !== undefined ||
      overrides.ageRangeMin !== undefined ||
      overrides.ageRangeMax !== undefined
    )
  }

  /** Parse and validate a value as a whole number, erroring with a clear message. */
  private parseInteger(raw: string, label: string): number {
    const value = Number(raw)
    if (!Number.isInteger(value)) {
      this.error(`${label} must be a whole number`)
    }

    return value
  }

  /**
   * Interactively prompt for each updatable field, treating a blank answer as
   * "leave unchanged". Used when the command is run without any update flags.
   */
  private async promptForFields(): Promise<AudienceOverrides> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const minRaw = blankToUndefined(await input({message: 'Min age'}))
    const maxRaw = blankToUndefined(await input({message: 'Max age'}))
    const gender = blankToUndefined(await input({message: 'Gender'}))
    const description = blankToUndefined(await input({message: 'Description'}))

    return {
      ageRangeMax: maxRaw === undefined ? undefined : this.parseInteger(maxRaw, 'Max age'),
      ageRangeMin: minRaw === undefined ? undefined : this.parseInteger(minRaw, 'Min age'),
      description,
      gender,
      label,
    }
  }

  /**
   * Resolve the audience id and overrides from the `--file` flag. The value may
   * point at an audience file or contain the raw JSON directly. Only `id` is
   * mandatory; at least one updatable property must also be present.
   */
  private async resolveFromFile(): Promise<ResolvedUpdate> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsed: unknown
    try {
      parsed = JSON.parse(value ?? '')
    } catch {
      return this.error(`Audience data from ${source} is not valid JSON`)
    }

    const fields = parseAudienceFile(parsed)

    if (fields.id === undefined) {
      return this.error(`Audience data from ${source} must contain an "id" string property`)
    }

    const overrides: AudienceOverrides = {
      ageRangeMax: fields.ageRangeMax,
      ageRangeMin: fields.ageRangeMin,
      description: fields.description,
      gender: fields.gender,
      label: fields.label,
    }

    if (!this.hasUpdate(overrides)) {
      return this.error(
        `Audience data from ${source} must contain "id" and at least one of "label", "ageRangeMin", "ageRangeMax", "gender" or "description"`,
      )
    }

    return {id: fields.id, overrides}
  }

  /**
   * Resolve the audience id and overrides from the individual flags. Only `id`
   * is mandatory (prompted for when omitted); at least one updatable field must
   * be supplied so the user can update any subset without providing them all.
   */
  private async resolveFromFlags(): Promise<ResolvedUpdate> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Audience ID'}),
      required: true,
    })

    let overrides: AudienceOverrides = {
      ageRangeMax: this.flags['age-range-max'],
      ageRangeMin: this.flags['age-range-min'],
      description: this.flags.description,
      gender: this.flags.gender,
      label: this.flags.label,
    }

    // No updatable field supplied as a flag. When running interactively, prompt
    // for each field so the user can change only the ones they want. When
    // non-interactive there is nothing to prompt, so require at least one field.
    if (!this.hasUpdate(overrides) && this.isInteractive()) {
      overrides = await this.promptForFields()
    }

    if (!this.hasUpdate(overrides)) {
      this.error(
        'Provide at least one field to update: --label, --age-range-min, --age-range-max, --gender or --description',
      )
    }

    return {id, overrides}
  }
}
