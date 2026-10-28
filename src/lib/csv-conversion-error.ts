export class CsvConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CsvConversionError'
  }
}
