import {BaseCommand} from '../../../../base-commands/base-command.js'
import {collectExportSecrets, secretSourceFlags} from '../secrets.service.js'
import {renderSecretsList} from './list.presenter.js'

export default class ExportsSecretsList extends BaseCommand<typeof ExportsSecretsList> {
  static description = 'List secret placeholders left in a directory of export files.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --dir ./export`,
    `<%= config.bin %> <%= command.id %> --dir ./export --json`,
  ]
  static flags = {...secretSourceFlags}

  async run(): Promise<{secrets: string[]}> {
    let secrets: string[]

    try {
      secrets = await collectExportSecrets(this.flags.dir)
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    this.log(renderSecretsList(secrets))

    return {secrets}
  }
}
