/** A problem with something the user supplied, safe to show as-is and not worth an error report. */
export class UserInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserInputError'
  }
}
