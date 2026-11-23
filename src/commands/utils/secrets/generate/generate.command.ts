import type {Mapping} from '../../../../lib/import/substitution-files.js'

import {BaseCommand} from '../../../../base-commands/base-command.js'
import {collectExportSecrets, secretSourceFlags} from '../secrets.service.js'

export default class ExportsSecretsGenerate extends BaseCommand<typeof ExportsSecretsGenerate> {
  static description =
    'Generate a stub secrets file, ready to populate, for every placeholder in a directory of export files.'
  static examples = [`<%= config.bin %> <%= command.id %> --dir ./export > hubname.secrets.json`]
  static flags = {...secretSourceFlags}

  async run(): Promise<{secrets: Mapping[]}> {
    let placeholders: string[]

    try {
      placeholders = await collectExportSecrets(this.flags.dir)
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    const secrets: Mapping[] = placeholders.map((from) => ({from, to: ''}))

    this.log(JSON.stringify({secrets}, null, 2))

    return {secrets}
  }
}
