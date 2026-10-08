`workforce utils`
=================

Utilities to support core commands

* [`workforce utils csv-to-json`](#workforce-utils-csv-to-json)

## `workforce utils csv-to-json`

Convert a CSV file into JSON files or a JSON Lines file using a mapping file.

```
USAGE
  $ workforce utils csv-to-json --csv <value> --mapping <value> [--verbose] [--dir <value> | --file <value>]
    [--filename-column <value> | ] [--output ndjson|json]

FLAGS
  --csv=<value>              (required) Path to the CSV file, or "-" to read it from stdin
  --dir=<value>              Directory to write one JSON file per row to (--output json)
  --file=<value>             File to write JSON Lines to instead of stdout (--output ndjson)
  --filename-column=<value>  CSV column used to name each JSON file; falls back to the row number
  --mapping=<value>          (required) Path to the mapping file, or "-" to read it from stdin
  --output=<option>          [default: ndjson] Output format: JSON Lines, or one JSON file per row
                             <options: ndjson|json>
  --verbose                  Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Convert a CSV file into JSON files or a JSON Lines file using a mapping file.

  The CSV must have a heading row, use "," as the delimiter and contain a single sheet of data.

  The mapping file is a JSON object of output keys to field mappings:
  {"column": "Name"}                              string value from a column (default type)
  {"column": "Price", "type": "number"}           type is string (default), number or boolean
  {"column": "Images", "split": "|"}              array from a delimited cell
  {"columns": ["Tag_1", "Tag_2"]}                 array from several columns
  {"column": "Stock", "type": "boolean", "default": false}   default used when the cell is empty
  {"value": "web"}                                constant value

  Use dots in an output key to nest values, e.g. "seo.title" produces {"seo": {"title": ...}}.
  Empty cells are left out of the output unless a default is set, and so are nested objects with no values.

  Full example. products.csv:
  SKU,Name,Price,Images,Stock,Tag_1,Tag_2,Tag_3,SEO Title,SEO Description
  A-100,Trail Shirt,29.99,front.png|back.png,yes,outdoor,summer,,Trail Shirt | Acme,"Lightweight, breathable shirt"
  B-200,Wool Hat,15,,,winter,,,,

  mapping.json:
  {
  "sku": {"column": "SKU"},
  "name": {"column": "Name"},
  "price": {"column": "Price", "type": "number"},
  "images": {"column": "Images", "split": "|"},
  "tags": {"columns": ["Tag_1", "Tag_2", "Tag_3"]},
  "inStock": {"column": "Stock", "type": "boolean", "default": false},
  "channel": {"value": "web"},
  "seo.title": {"column": "SEO Title"},
  "seo.description": {"column": "SEO Description"}
  }

  Output (JSON Lines):
  {"sku":"A-100","name":"Trail Shirt","price":29.99,"images":["front.png","back.png"],"tags":["outdoor","summer"],"inSto
  ck":true,"channel":"web","seo":{"title":"Trail Shirt | Acme","description":"Lightweight, breathable shirt"}}
  {"sku":"B-200","name":"Wool Hat","price":15,"tags":["winter"],"inStock":false,"channel":"web"}

EXAMPLES
  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json

  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json > products.jsonl

  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json --file products.jsonl

  $ workforce utils csv-to-json --csv products.csv --mapping mapping.json --output json --dir ./out --filename-column SKU

  cat products.csv | workforce utils csv-to-json --csv - --mapping mapping.json
```

_See code: [src/commands/utils/csv-to-json/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/utils/csv-to-json/index.ts)_
