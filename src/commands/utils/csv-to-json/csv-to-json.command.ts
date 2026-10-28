import {Flags} from '@oclif/core'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

import type {MappedRecord} from '../../../types/csv-to-json.js'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {formatExport} from '../../../lib/export.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {buildFileNames} from './build-file-names.service.js'
import {convertTable} from './convert-table.service.js'
import {parseCsv} from './parse-csv.service.js'
import {parseMapping} from './parse-mapping.service.js'

/** Caps parse/convert updates so non-TTY logs stay short. */
const PROGRESS_STEPS = 20

function percentReporter(label: string, update: (text: string) => void): (fraction: number) => void {
  let lastStep = -1
  return (fraction) => {
    const step = Math.floor(fraction * PROGRESS_STEPS)
    if (step > lastStep && step < PROGRESS_STEPS) {
      lastStep = step
      const percent = Math.round((step / PROGRESS_STEPS) * 100)
      update(`${`[${percent}%]`.padStart(6)} ${label}`)
    }
  }
}

export default class UtilsCsvToJson extends BaseCommand<typeof UtilsCsvToJson> {
  static description = `Convert a CSV file into JSON files or a JSON Lines file using a mapping file.

The CSV must have a heading row, use "," as the delimiter and contain a single sheet of data.

The mapping file is a JSON object of output keys to field mappings:
  {"column": "Name"}                              string value from a column (default type)
  {"column": "Price", "type": "number"}           type is string (default), number or boolean
  {"column": "Images", "split": "|"}              array from a delimited cell
  {"columns": ["Tag_1", "Tag_2"]}                 array from several columns
  {"column": "Keyword"}                           array from a heading repeated in the CSV (Keyword,Keyword,...)
  {"column": "Stock", "type": "boolean", "default": false}   default used when the cell is empty
  {"value": "web"}                                constant value

Use dots in an output key to nest values, e.g. "seo.title" produces {"seo": {"title": ...}}.
Empty cells are left out of the output unless a default is set, and so are nested objects with no values.

Full example. products.csv:
  SKU,Name,Price,Stock,Tag_1,Tag_2,Tag_3
  A-100,Shirt,29.99,yes,outdoor,summer,
  B-200,Hat,15,,winter,,

mapping.json:
  {
    "sku": {"column": "SKU"},
    "name": {"column": "Name"},
    "price": {"column": "Price", "type": "number"},
    "tags": {"columns": ["Tag_1", "Tag_2", "Tag_3"]},
    "inStock": {"column": "Stock", "type": "boolean", "default": false},
    "meta.channel": {"value": "web"}
  }

Output (JSON Lines):
  {"sku":"A-100","name":"Shirt","price":29.99,"tags":["outdoor","summer"],"inStock":true,"meta":{"channel":"web"}}
  {"sku":"B-200","name":"Hat","price":15,"tags":["winter"],"inStock":false,"meta":{"channel":"web"}}`
  static examples = [
    `<%= config.bin %> <%= command.id %> --csv products.csv --mapping mapping.json`,
    `<%= config.bin %> <%= command.id %> --csv products.csv --mapping mapping.json > products.jsonl`,
    `<%= config.bin %> <%= command.id %> --csv products.csv --mapping mapping.json --file products.jsonl`,
    `<%= config.bin %> <%= command.id %> --csv products.csv --mapping mapping.json --output json --dir ./out --filename-column SKU`,
    `cat products.csv | <%= config.bin %> <%= command.id %> --csv - --mapping mapping.json`,
  ]
  static flags = {
    csv: Flags.string({
      description: 'Path to the CSV file, or "-" to read it from stdin',
      required: true,
    }),
    dir: Flags.string({
      description: 'Directory to write one JSON file per row to (--output json)',
      exclusive: ['file'],
    }),
    file: Flags.string({
      description: 'File to write JSON Lines to instead of stdout (--output ndjson)',
      exclusive: ['dir', 'filename-column'],
    }),
    'filename-column': Flags.string({
      description: 'CSV column used to name each JSON file; falls back to the row number',
      exclusive: ['file'],
    }),
    mapping: Flags.string({
      description: 'Path to the mapping file, or "-" to read it from stdin',
      required: true,
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format: JSON Lines, or one JSON file per row',
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<void> {
    if (this.flags.csv === '-' && this.flags.mapping === '-') {
      this.error('Only one of --csv and --mapping can be read from stdin')
    }

    const format = this.flags.output
    if (format === 'json' && this.flags.dir === undefined) {
      this.error('The --dir flag is required when using --output json')
    }

    if (format === 'ndjson' && (this.flags.dir !== undefined || this.flags['filename-column'] !== undefined)) {
      this.error('The --dir and --filename-column flags can only be used with --output json')
    }

    const {value: csvContents} = await this.resolveFlagFile('csv', {required: true})
    const {value: mappingContents} = await this.resolveFlagFile('mapping', {required: true})

    const {fileNames, records} = await this.convert(csvContents, mappingContents)

    await (format === 'json' ? this.writeJsonFiles(records, fileNames) : this.writeJsonLines(records))
  }

  private async convert(
    csvContents: string,
    mappingContents: string,
  ): Promise<{fileNames: string[]; records: MappedRecord[]}> {
    return this.withProgress('Parsing CSV...', async (update) => {
      try {
        const mapping = parseMapping(mappingContents)
        const table = await parseCsv(csvContents, percentReporter('Parsing CSV', update))
        update(`Converting ${table.rows.length} row(s)...`)
        const records = await convertTable(table, mapping, percentReporter('Converting rows', update))
        const fileNames = this.flags.output === 'json' ? buildFileNames(table, this.flags['filename-column']) : []
        return {fileNames, records}
      } catch (error) {
        if (error instanceof CsvConversionError) {
          return this.error(error.message)
        }

        throw error
      }
    })
  }

  private async writeJsonFiles(records: MappedRecord[], fileNames: string[]): Promise<void> {
    const dir = await this.resolveEmptyDirectory({
      flagName: 'dir',
      missingError: 'The --dir flag is required when using --output json',
      prepareError: 'Could not prepare the output directory',
      promptMessage: 'Output directory',
    })

    await forEachWithProgress(records, {
      label: (_record, index) => `Writing file "${fileNames[index]}"`,
      // sequential writes avoid exhausting file descriptors on large CSVs
      process: (record, index) => writeFile(join(dir, fileNames[index]), `${JSON.stringify(record, null, 2)}\n`),
    })

    this.logToStderr(`Wrote ${records.length} file(s) to ${dir}`)
  }

  private async writeJsonLines(records: MappedRecord[]): Promise<void> {
    const lines = formatExport(records, 'ndjson')

    if (this.flags.file === undefined) {
      if (records.length > 0) {
        this.log(lines)
      }

      return
    }

    await writeFile(this.flags.file, records.length > 0 ? `${lines}\n` : '')
    this.logToStderr(`Wrote ${records.length} line(s) to ${this.flags.file}`)
  }
}
