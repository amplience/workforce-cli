`workforce utils`
=================

Utilities to support core commands.

* [`workforce utils csv-to-json`](#workforce-utils-csv-to-json)
* [`workforce utils json-to-csv`](#workforce-utils-json-to-csv)
* [`workforce utils secrets generate`](#workforce-utils-secrets-generate)
* [`workforce utils secrets list`](#workforce-utils-secrets-list)

## `workforce utils csv-to-json`

Convert a CSV file into JSON files or a JSON Lines file using a mapping file.

```
USAGE
  $ workforce utils csv-to-json --csv <value> --mapping <value> [--no-input] [--verbose] [--filename-column <value>]
    [--format ndjson|json] [--output <value>]

FLAGS
  --csv=<value>              (required) Path to the CSV file, or "-" to read it from stdin.
  --filename-column=<value>  CSV column used to name each JSON file; falls back to the row number (--format json).
  --format=<option>          [default: ndjson] Output format: JSON Lines, or one JSON file per row.
                             <options: ndjson|json>
  --mapping=<value>          (required) Path to the mapping file, or "-" to read it from stdin.
  --no-input                 Never prompt for input; fail if required input is missing.
  --output=<value>           File to write JSON Lines to instead of stdout (--format ndjson), or directory to write one
                             JSON file per row to (--format json).
  --verbose                  Print the full stack trace when an unexpected error occurs.

DESCRIPTION
  Convert a CSV file into JSON files or a JSON Lines file using a mapping file.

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
  {"sku":"B-200","name":"Hat","price":15,"tags":["winter"],"inStock":false,"meta":{"channel":"web"}}.

EXAMPLES
  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json > products.jsonl

  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json --output products.jsonl

  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json --format json --output ./out --filename-column SKU

  cat products.csv | workforce utils csv-to-json --csv - --mapping mapping.json > products.jsonl
```

_See code: [src/commands/utils/csv-to-json/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/utils/csv-to-json/index.ts)_

## `workforce utils json-to-csv`

Convert a JSON Lines file or a folder of JSON files into a CSV file using a mapping file.

```
USAGE
  $ workforce utils json-to-csv --input <value> --mapping <value> [--no-input] [--verbose] [--file <value>]

FLAGS
  --file=<value>     File to write the CSV to instead of stdout.
  --input=<value>    (required) Path to a .jsonl file or a folder of .json files, or "-" to read JSON Lines from stdin.
  --mapping=<value>  (required) Path to the mapping file, or "-" to read it from stdin.
  --no-input         Never prompt for input; fail if required input is missing.
  --verbose          Print the full stack trace when an unexpected error occurs.

DESCRIPTION
  Convert a JSON Lines file or a folder of JSON files into a CSV file using a mapping file.

  The input is a .jsonl file (one JSON object per line) or a folder of .json files (one JSON object per file). Use "-"
  to read JSON Lines from stdin.
  The CSV has a heading row, uses "," as the delimiter and contains a single sheet of data. Cells are quoted when
  needed.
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
  B-200,Hat,15,winter,,,false.

EXAMPLES
  $ workforce utils json-to-csv --input results.jsonl --mapping mapping.json > results.csv

  $ workforce utils json-to-csv --input results.jsonl --mapping mapping.json --file results.csv

  $ workforce utils json-to-csv --input ./out --mapping mapping.json --file results.csv

  cat results.jsonl | workforce utils json-to-csv --input - --mapping mapping.json > results.csv

  cat mapping.json | workforce utils json-to-csv --input results.jsonl --mapping - > results.csv
```

_See code: [src/commands/utils/json-to-csv/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/utils/json-to-csv/index.ts)_

## `workforce utils secrets generate`

Generate a stub secrets file, ready to populate, for every placeholder in a directory of export files.

```
USAGE
  $ workforce utils secrets generate --dir <value> [--no-input] [--verbose]

FLAGS
  --dir=<value>  (required) Path to a directory of export files (.json/.jsonl, searched recursively) to scan for secret
                 placeholders.
  --no-input     Never prompt for input; fail if required input is missing.
  --verbose      Print the full stack trace when an unexpected error occurs.

DESCRIPTION
  Generate a stub secrets file, ready to populate, for every placeholder in a directory of export files.

EXAMPLES
  $ workforce utils secrets generate --dir ./export > hubname.secrets.json
```

_See code: [src/commands/utils/secrets/generate/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/utils/secrets/generate/index.ts)_

## `workforce utils secrets list`

List secret placeholders left in a directory of export files.

```
USAGE
  $ workforce utils secrets list --dir <value> [--json] [--no-input] [--verbose]

FLAGS
  --dir=<value>  (required) Path to a directory of export files (.json/.jsonl, searched recursively) to scan for secret
                 placeholders.
  --no-input     Never prompt for input; fail if required input is missing.
  --verbose      Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List secret placeholders left in a directory of export files.

EXAMPLES
  $ workforce utils secrets list --dir ./export

  $ workforce utils secrets list --dir ./export --json
```

_See code: [src/commands/utils/secrets/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/utils/secrets/list/index.ts)_
