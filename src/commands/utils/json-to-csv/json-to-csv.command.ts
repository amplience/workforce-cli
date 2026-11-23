import {Flags} from '@oclif/core'
import {stringify} from 'csv-stringify/sync'
import {writeFile} from 'node:fs/promises'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {parseMapping} from '../csv-to-json/parse-mapping.service.js'
import {convertRecords} from './convert-records.service.js'
import {readJsonRecords} from './read-json-input.service.js'

const STDIN_SENTINEL = '-'

export default class UtilsJsonToCsv extends BaseCommand<typeof UtilsJsonToCsv> {
  static description = `Convert a JSON Lines file or a folder of JSON files into a CSV file using a mapping file.

The input is a .jsonl file (one JSON object per line) or a folder of .json files (one JSON object per file). Use "-" to read JSON Lines from stdin.
The CSV has a heading row, uses "," as the delimiter and contains a single sheet of data. Cells are quoted when needed.
No profile or authentication is required.

The mapping file is the same format used by "utils csv-to-json": a JSON object of JSON paths to field mappings.
  {"column": "Name"}                              string cell from a value (default type)
  {"column": "Price", "type": "number"}           type is string (default), number or boolean
  {"column": "Images", "split": "|"}              array joined into a single delimited cell
  {"columns": ["Tag_1", "Tag_2"]}                 array spread across several columns
  {"column": "Keyword"}                           array written as a repeated heading (Keyword,Keyword,...)
  {"column": "Stock", "type": "boolean", "default": false}   default used when the value is missing or null
  {"value": "web"}                                constant, ignored because it has no column

Use dots in a key to read nested values, e.g. "seo.title" reads {"seo": {"title": ...}}.
Columns are written in mapping order. Missing or null values become empty cells unless a default is set.
Conversion fails if a value cannot be converted to its type, an array has more items than "columns" lists,
or a joined item contains the split delimiter. Each CSV column can be mapped by only one key.

Cell values are written as-is: a cell starting with =, +, - or @ may be treated as a formula by spreadsheet software.

Full example. products.jsonl:
  {"sku":"A-100","name":"Shirt","price":29.99,"tags":["outdoor","summer"],"inStock":true}
  {"sku":"B-200","name":"Hat","price":15,"tags":["winter"]}

mapping.json:
  {
    "sku": {"column": "SKU"},
    "name": {"column": "Name"},
    "price": {"column": "Price", "type": "number"},
    "tags": {"columns": ["Tag_1", "Tag_2", "Tag_3"]},
    "inStock": {"column": "Stock", "type": "boolean", "default": false}
  }

Output (CSV):
  SKU,Name,Price,Tag_1,Tag_2,Tag_3,Stock
  A-100,Shirt,29.99,outdoor,summer,,true
  B-200,Hat,15,winter,,,false.`
  static examples = [
    `<%= config.bin %> <%= command.id %> --input results.jsonl --mapping mapping.json > results.csv`,
    `<%= config.bin %> <%= command.id %> --input results.jsonl --mapping mapping.json --file results.csv`,
    `<%= config.bin %> <%= command.id %> --input ./out --mapping mapping.json --file results.csv`,
    `cat results.jsonl | <%= config.bin %> <%= command.id %> --input - --mapping mapping.json > results.csv`,
    `cat mapping.json | <%= config.bin %> <%= command.id %> --input results.jsonl --mapping - > results.csv`,
  ]
  static flags = {
    file: Flags.string({
      description: 'File to write the CSV to instead of stdout.',
    }),
    input: Flags.string({
      description: 'Path to a .jsonl file or a folder of .json files, or "-" to read JSON Lines from stdin.',
      required: true,
    }),
    mapping: Flags.string({
      description: 'Path to the mapping file, or "-" to read it from stdin.',
      required: true,
    }),
  }

  async run(): Promise<void> {
    if (this.flags.input === STDIN_SENTINEL && this.flags.mapping === STDIN_SENTINEL) {
      this.error('Only one of --input and --mapping can be read from stdin')
    }

    const {value: mappingContents} = await this.resolveFlagFile('mapping', {required: true})
    const {csv, rowCount} = await this.convert(mappingContents)

    await this.writeCsv(csv, rowCount)
  }

  private async convert(mappingContents: string): Promise<{csv: string; rowCount: number}> {
    return this.withProgress('Reading JSON...', async (update) => {
      try {
        const mapping = parseMapping(mappingContents)
        const records = await readJsonRecords(this.flags.input, async () => {
          const {value} = await this.resolveFlagFile('input', {required: true})
          return value
        })
        update(`Converting ${records.length} record(s)...`)
        const rows = convertRecords(records, mapping)
        return {csv: stringify(rows, {delimiter: ','}), rowCount: records.length}
      } catch (error) {
        if (error instanceof CsvConversionError) {
          return this.error(error.message)
        }

        throw error
      }
    })
  }

  private async writeCsv(csv: string, rowCount: number): Promise<void> {
    if (this.flags.file === undefined) {
      // stringify always terminates the last record, and this.log adds its own newline
      this.log(csv.slice(0, -1))
      return
    }

    await writeFile(this.flags.file, csv)
    this.logToStderr(`Wrote ${rowCount} row(s) to ${this.flags.file}`)
  }
}
