import {createExtension, updateExtension} from '../../extensions.service.js'
import {createExtensionRelease, updateExtensionRelease} from '../../releases/releases.service.js'
import {
  createExtensionInstance,
  type CreateExtensionInstanceInput,
  updateExtensionInstance,
  type UpdateExtensionInstanceInput,
} from '../instances.service.js'

type CreateExtensionInput = Parameters<typeof createExtension>[1]
type UpdateExtensionInput = Parameters<typeof updateExtension>[1]
type CreateExtensionReleaseInput = Parameters<typeof createExtensionRelease>[1]
type UpdateExtensionReleaseInput = Parameters<typeof updateExtensionRelease>[1]

export type ExtensionMutations = {
  createExtension(input: CreateExtensionInput): Promise<{id?: string}>
  createInstance(input: CreateExtensionInstanceInput): Promise<{id?: string}>
  createRelease(input: CreateExtensionReleaseInput): Promise<{id?: string}>
  updateExtension(input: UpdateExtensionInput): Promise<void>
  updateInstance(input: UpdateExtensionInstanceInput): Promise<void>
  updateRelease(input: UpdateExtensionReleaseInput): Promise<void>
}

export function liveMutations(token: string): ExtensionMutations {
  return {
    async createExtension(input) {
      return createExtension(token, input)
    },
    async createInstance(input) {
      return createExtensionInstance(token, input)
    },
    async createRelease(input) {
      return createExtensionRelease(token, input)
    },
    async updateExtension(input) {
      await updateExtension(token, input)
    },
    async updateInstance(input) {
      await updateExtensionInstance(token, input)
    },
    async updateRelease(input) {
      await updateExtensionRelease(token, input)
    },
  }
}

export function dryRunMutations(): ExtensionMutations {
  return {
    createExtension: async () => ({}),
    createInstance: async () => ({}),
    createRelease: async () => ({}),
    async updateExtension() {},
    async updateInstance() {},
    async updateRelease() {},
  }
}
