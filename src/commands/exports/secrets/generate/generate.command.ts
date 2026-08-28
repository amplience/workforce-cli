import type {Mapping} from '../../../../lib/import/substitution-files.js'

import {BaseCommand} from '../../../../base-commands/base-command.js'
import {collectExportSecrets, hasSecretSource, secretSourceFlags} from '../secrets.service.js'

export default class ExportsSecretsGenerate extends BaseCommand<typeof ExportsSecretsGenerate> {
  static description =
    'Generate a stub secrets file, ready to populate, for every placeholder in an exported file and/or dependencies directory'
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.json > hubname.secrets.json`,
    `<%= config.bin %> <%= command.id %> --dependencies ./export-dependencies > hubname.secrets.json`,
  ]
  static flags = {...secretSourceFlags}

  async run(): Promise<{secrets: Mapping[]}> {
    if (!hasSecretSource(this.flags)) {
      this.error('Provide at least one of --file or --dependencies')
    }

    const {value: fileContents} = await this.resolveFlagFile('file')

    let placeholders: string[]

    try {
      placeholders = await collectExportSecrets({dependencies: this.flags.dependencies, fileContents})
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    const secrets: Mapping[] = placeholders.map((from) => ({from, to: ''}))

    this.log(JSON.stringify({secrets}, null, 2))

    return {secrets}
  }
}
