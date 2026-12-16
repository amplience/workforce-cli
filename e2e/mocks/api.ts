/**
 * Mocks layer: the shared MSW GraphQL link every mock factory attaches its handlers to. Factories in this folder
 * are imported by specs.
 */
import {graphql} from 'msw/graphql'

// The CLI always posts to `<GRAPHQL_ENDPOINT>`, which the mock server serves at /graphql.
export const api = graphql.link('*/graphql')
