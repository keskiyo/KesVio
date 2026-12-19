import { queryTokenVariants } from '../../../../shared/lib/searchQueryVariants'
import { purposeQueries } from './purpose'

export interface QueryToken {
	value: string
	variants: string[]
}

function queryTokens(query: string): QueryToken[] {
	return query
		.trim()
		.toLocaleLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.map(value => ({ value, variants: queryTokenVariants(value) }))
}

function phraseVariants(tokens: QueryToken[]): string[] {
	const depth = tokens.reduce(
		(n, token) => Math.max(n, token.variants.length),
		0,
	)
	const phrases: string[] = []
	for (let index = 0; index < depth; index += 1)
		phrases.push(
			tokens.map(token => token.variants[index] ?? token.value).join(' '),
		)
	return phrases
}

export function prepareQuery(query: string) {
	const tokens = queryTokens(query)
	return {
		tokens,
		phrases: tokens.length > 1 ? phraseVariants(tokens) : [],
		purposes: purposeQueries(tokens.map(token => token.value).join(' ')),
	}
}

export type PreparedQuery = ReturnType<typeof prepareQuery>
