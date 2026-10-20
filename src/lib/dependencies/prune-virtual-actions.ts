type FlowAction = {
  action: string
  config?: Record<string, unknown>
}

type ExtensionInstanceOption = {
  id: string
  releaseId?: string
}

type ExtensionReleaseOption = {
  id: string
}

type WebhookListenerOption = {
  webhookId: string
}

type InstanceIdSchemaProperty = {
  default?: string
  oneOf?: Array<{const?: string}>
}

type VirtualActionConfig = {
  schema?: {
    properties?: {
      instanceId?: InstanceIdSchemaProperty
    }
  }
}

type VirtualAction = {
  baseAction?: string
  config?: VirtualActionConfig
  data?: {
    instances?: ExtensionInstanceOption[]
    releases?: ExtensionReleaseOption[]
    webhookListeners?: WebhookListenerOption[]
  }
  name: string
}

type FlowDefinition = {
  actions?: FlowAction[]
  virtualActions?: VirtualAction[]
}

/**
 * Prune the instance/release/webhook picker options embedded in a flow
 * definition's `virtualActions` down to the ones the flow's own `actions`
 * actually reference. `virtualActions` is full hub-wide picker metadata the API
 * embeds for the flow editor (e.g. every webhook listener, or every release of
 * an extension, on the hub) rather than just what the flow selected. Returns `flowJson`
 * unchanged (no error) when it is not valid JSON or has no `virtualActions`, so
 * this is safe to apply unconditionally to every exported flow.
 */
export function pruneVirtualActions(flowJson: string): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(flowJson)
  } catch {
    return flowJson
  }

  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as FlowDefinition).virtualActions)) {
    return flowJson
  }

  const def = parsed as FlowDefinition
  const actions = def.actions ?? []

  def.virtualActions = (def.virtualActions ?? []).map((virtualAction) => pruneVirtualAction(virtualAction, actions))

  return JSON.stringify(def)
}

function pruneVirtualAction(virtualAction: VirtualAction, actions: FlowAction[]): VirtualAction {
  const configs = actions.filter((action) => action.action === virtualAction.name).map((action) => action.config ?? {})

  switch (virtualAction.baseAction) {
    case 'extension-action': {
      return pruneExtensionAction(virtualAction, configs)
    }

    case 'webhook-trigger-base': {
      return pruneWebhookTrigger(virtualAction, configs)
    }

    default: {
      return virtualAction
    }
  }
}

/** Collects the distinct string values of `key` across every matching action's config. */
function usedStringConfigValues(configs: Array<Record<string, unknown>>, key: string): Set<string> {
  const values = new Set<string>()
  for (const config of configs) {
    const value = config[key]
    if (typeof value === 'string') {
      values.add(value)
    }
  }

  return values
}

function pruneWebhookTrigger(virtualAction: VirtualAction, configs: Array<Record<string, unknown>>): VirtualAction {
  if (virtualAction.data?.webhookListeners === undefined) {
    return virtualAction
  }

  const usedWebhookIds = usedStringConfigValues(configs, 'amp:webhookId')

  return {
    ...virtualAction,
    data: {
      ...virtualAction.data,
      webhookListeners: virtualAction.data.webhookListeners.filter((listener) =>
        usedWebhookIds.has(listener.webhookId),
      ),
    },
  }
}

function pruneExtensionAction(virtualAction: VirtualAction, configs: Array<Record<string, unknown>>): VirtualAction {
  const usedInstanceIds = usedStringConfigValues(configs, 'instanceId')
  const instances = virtualAction.data?.instances ?? []
  const keptInstances = instances.filter((instance) => usedInstanceIds.has(instance.id))
  const keptReleaseIds = new Set(
    keptInstances.flatMap((instance) => (instance.releaseId === undefined ? [] : [instance.releaseId])),
  )

  return {
    ...virtualAction,
    config: pruneInstanceIdSchema(virtualAction.config, usedInstanceIds, keptInstances),
    data:
      virtualAction.data === undefined
        ? undefined
        : {
            ...virtualAction.data,
            instances: keptInstances,
            releases: (virtualAction.data.releases ?? []).filter((release) => keptReleaseIds.has(release.id)),
          },
  }
}

/**
 * Prune the extension-action config schema's `instanceId` picker (`oneOf`) to
 * the kept instances too, otherwise a pruned-away instance id would still be
 * embedded there as a literal string. Re-points `default` at a kept instance
 * when it was pointing at one that got pruned away.
 */
function pruneInstanceIdSchema(
  config: undefined | VirtualActionConfig,
  usedInstanceIds: Set<string>,
  keptInstances: ExtensionInstanceOption[],
): undefined | VirtualActionConfig {
  const schema = config?.schema
  const instanceId = schema?.properties?.instanceId
  if (schema === undefined || instanceId === undefined) {
    return config
  }

  const oneOf = (instanceId.oneOf ?? []).filter(
    (option) => option.const !== undefined && usedInstanceIds.has(option.const),
  )
  const defaultId =
    instanceId.default !== undefined && usedInstanceIds.has(instanceId.default)
      ? instanceId.default
      : keptInstances[0]?.id

  return {
    ...config,
    schema: {
      ...schema,
      properties: {
        ...schema.properties,
        instanceId: {...instanceId, default: defaultId, oneOf},
      },
    },
  }
}
