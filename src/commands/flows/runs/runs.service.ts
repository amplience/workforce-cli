/**
 * GraphQL selection set for a `ContentFlowRun`, shared by every operation that
 * returns one (get, list, export) so their output shape is identical.
 */
export const FLOW_RUN_FIELDS = `id
            label
            flow {
              id
            }
            status
            createdDate
            updatedDate
            tags
            attributes { key value }
            cmsHub {
              id
            }
            organization {
              id
            }
            invoker {
              ... on User {
                id
                __typename
              }
              ... on WebhookListener {
                id
                __typename
              }
            }`
