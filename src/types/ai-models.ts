export type AIModel = {
  description: string
  enabled: boolean
  id: string
  inputModalities: {
    image: boolean
  }
  label: string
  lifecycle: {
    retirementDate: null | string
    stage: string
  }
  outputModalities: {
    structuredOutputs: {
      supported: boolean
    }
    text: {
      supported: boolean
    }
  }
  provider: {
    imageFile: null | string
    label: string
  }
}

export type AIModelConfig = {
  enabled: boolean
  id: string
  label?: string
}
