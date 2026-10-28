import {z} from 'zod'

export const CELL_TYPES = ['boolean', 'number', 'string'] as const

const nonEmptyString = (message: string) => z.string(message).min(1, message)

const scalar = (message: string) => z.union([z.string(), z.number(), z.boolean()], message)

const cellTypeSchema = z.enum(CELL_TYPES, {
  error: (issue) => `has invalid type "${String(issue.input)}" (use ${CELL_TYPES.join(', ')})`,
})

const unknownKeysMessage = (issue: {code: string; keys?: string[]}): string | undefined =>
  issue.code === 'unrecognized_keys' ? `has unknown option(s): ${(issue.keys ?? []).join(', ')}` : undefined

const COLUMNS_MESSAGE = '"columns" must be a non-empty array of column names'

export const columnMappingSchema = z
  .strictObject(
    {
      column: nonEmptyString('"column" must be a non-empty string'),
      default: scalar('"default" must be a string, number or boolean').optional(),
      split: nonEmptyString('"split" must be a non-empty string').optional(),
      type: cellTypeSchema.optional(),
    },
    {error: unknownKeysMessage},
  )
  .superRefine((field, context) => {
    if (field.split !== undefined && field.default !== undefined) {
      context.addIssue({code: 'custom', message: 'cannot combine "split" and "default"'})
    }

    const expectedType = field.type ?? 'string'
    if (field.default !== undefined && typeof field.default !== expectedType) {
      context.addIssue({code: 'custom', message: `"default" must be a ${expectedType}`})
    }
  })

export const columnsMappingSchema = z.strictObject(
  {
    columns: z.array(nonEmptyString(COLUMNS_MESSAGE), COLUMNS_MESSAGE).min(1, COLUMNS_MESSAGE),
    type: cellTypeSchema.optional(),
  },
  {error: unknownKeysMessage},
)

export const valueMappingSchema = z.strictObject(
  {value: scalar('"value" must be a string, number or boolean')},
  {error: unknownKeysMessage},
)

export type CellType = z.infer<typeof cellTypeSchema>
export type ColumnMapping = z.infer<typeof columnMappingSchema>
export type ColumnsMapping = z.infer<typeof columnsMappingSchema>
export type ValueMapping = z.infer<typeof valueMappingSchema>
export type FieldMapping = ColumnMapping | ColumnsMapping | ValueMapping

export type Mapping = Record<string, FieldMapping>

export type CsvRow = Record<string, string[]>

export type MappedValue = Array<boolean | number | string> | boolean | number | string

export type MappedRecord = {[key: string]: MappedRecord | MappedValue}
