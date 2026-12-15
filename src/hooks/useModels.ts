import { useQuery } from '@tanstack/react-query'
import { apiFetchJson } from '@/lib/api'
import { FALLBACK_MODEL_CHOICES, ModelChoices, ProvidersFile, modelChoicesFromBundle } from '@/lib/models'

// Model choices from GET /v1/providers; the built-in list when that call fails.
export function useModelChoices(): ModelChoices {
  const { data } = useQuery({
    queryKey: ['providers'],
    queryFn: async () => {
      try {
        return modelChoicesFromBundle(await apiFetchJson<ProvidersFile>('/providers'))
      } catch {
        return FALLBACK_MODEL_CHOICES
      }
    },
    staleTime: 5 * 60 * 1000,
  })
  return data ?? FALLBACK_MODEL_CHOICES
}
