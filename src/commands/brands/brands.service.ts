import type {Brand} from '../../types/brands.js'

import {graphqlRequest} from '../../lib/graphql.js'

export const BRAND_FIELDS = `id
      label
      brandName
      locale
      tone {
        id
        label
      }
      brandValues {
        label
        description
      }
      brandRuleExclusions
      brandRuleSubstitutions {
        term
        substitute
      }`

const LIST_BRANDS_QUERY = `query ListContentGenerationBrandVoices($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationBrandVoices {
        edges {
          node {
            ${BRAND_FIELDS}
          }
        }
      }
    }
  }
}`

type ListBrandsResponse = {
  node?: {
    contentGenerationBrandVoices?: {
      edges?: Array<{node?: Brand}>
    }
  }
}

export async function fetchBrands(token: string, hubId: string): Promise<Brand[]> {
  const data = await graphqlRequest<ListBrandsResponse>(token, LIST_BRANDS_QUERY, 'fetch brands', {hubId})

  const edges = data.node?.contentGenerationBrandVoices?.edges ?? []

  return edges.flatMap((edge) => (edge.node ? [edge.node] : []))
}
