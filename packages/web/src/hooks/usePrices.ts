import { EvmAddress } from '@kalani/lib/types'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

// Spot prices come from yearn.fi's public, CORS-open proxy to yearn-prices.
// It takes `chain:address` keys and returns at most 50 coins per request.
const SPOT_PRICES_API = 'https://yearn.fi/api/prices/spot'
const MAX_COINS_PER_REQUEST = 50

const CHAIN_NAMES: Record<number, string> = {
  1: 'ethereum',
  10: 'optimism',
  100: 'gnosis',
  137: 'polygon',
  146: 'sonic',
  250: 'fantom',
  8453: 'base',
  42161: 'arbitrum',
  80094: 'berachain',
  747474: 'katana'
}

type SpotPriceResponse = {
  coins?: Record<string, { prices?: { price?: number }[] }>
}

async function fetchSpotPrices(chainId: number, tokens: EvmAddress[]) {
  const result = tokens.reduce((acc: { [key: EvmAddress]: number }, token) => {
    acc[token] = 0
    return acc
  }, {})

  const chainName = CHAIN_NAMES[chainId]
  if (!chainName || tokens.length === 0) return result

  const keys = [...new Set(tokens.map(token => `${chainName}:${token.toLowerCase()}`))]
  const batches = Array.from({ length: Math.ceil(keys.length / MAX_COINS_PER_REQUEST) }, (_, index) =>
    keys.slice(index * MAX_COINS_PER_REQUEST, (index + 1) * MAX_COINS_PER_REQUEST))

  const responses = await Promise.all(batches.map(async batch => {
    try {
      const url = `${SPOT_PRICES_API}?coins=${encodeURIComponent(JSON.stringify(batch))}`
      const response = await fetch(url)
      if (!response.ok) return {}
      const body = await response.json() as SpotPriceResponse
      return body.coins ?? {}
    } catch {
      return {}
    }
  }))
  const coins = Object.assign({}, ...responses) as NonNullable<SpotPriceResponse['coins']>

  for (const token of tokens) {
    const price = coins[`${chainName}:${token.toLowerCase()}`]?.prices?.find(point => (point.price ?? 0) > 0)?.price
    if (price !== undefined && Number.isFinite(price)) result[token] = price
  }

  return result
}

export default function usePrices(chainId: number, tokens: EvmAddress[]) {
  const fallbackData = tokens.reduce((acc: { [key: EvmAddress]: number }, token) => {
    acc[token] = 0
    return acc
  }, {})

  const query = useSuspenseQuery({
    queryKey: ['spot-prices', chainId, tokens],
    queryFn: () => fetchSpotPrices(chainId, tokens).catch(() => fallbackData)
  })

  return {
    ...query,
    data: query.data ?? fallbackData
  }
}

export function usePrice(chainId: number, token: EvmAddress) {
  const result = usePrices(chainId, [token])
  return useMemo(() => result.data[token] ?? 0, [result.data, token])
}
