import {BaseCommand} from '../../../../base-commands/base-command.js'
import {collectExportSecrets, hasSecretSource, secretSourceFlags} from '../secrets.service.js'
import {renderSecretsList} from './list.presenter.js'

export default class ExportsSecretsList extends BaseCommand<typeof ExportsSecretsList> {
  static description = 'List secret placeholders left in an exported file and/or dependencies directory'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.json`,
    `<%= config.bin %> <%= command.id %> --dependencies ./export-dependencies`,
    `<%= config.bin %> <%= command.id %> --file ./export.json --dependencies ./export-dependencies --json`,
  ]
  static flags = {...secretSourceFlags}

  async run(): Promise<{secrets: string[]}> {
    if (!hasSecretSource(this.flags)) {
      this.error('Provide at least one of --file or --dependencies')
    }

    const {value: fileContents} = await this.resolveFlagFile('file')

    let secrets: string[]

    try {
      secrets = await collectExportSecrets({dependencies: this.flags.dependencies, fileContents})
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    this.log(renderSecretsList(secrets))

    return {secrets}
  }
}
