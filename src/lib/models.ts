// Model choices for starting an investigation.
//
// The list comes from the API's provider bundle (GET /v1/providers). We use
// the plain Claude API IDs (the `anthropic` provider): the worker accepts a
// plain ID on every provider and maps it to the Bedrock ID itself, while a
// Bedrock ID (us.anthropic.*) fails when the worker uses the Claude API. The
// API has no reliable "provider in use" signal for the UI to pick a column.

export interface ModelOption {
  alias: string
  id: string
}

export interface ModelChoices {
  options: ModelOption[]
  defaultId: string
}

interface ProviderBundle {
  models?: Record<string, unknown>
  defaultModel?: string
}

export interface ProvidersFile {
  providers?: Record<string, ProviderBundle>
}

// The provider whose IDs we send (see above).
export const MODEL_PROVIDER = 'anthropic'

// Model sent when nothing else names one; same as the API's and the worker's default.
export const DEFAULT_MODEL_ID = 'claude-sonnet-5-5'

// Used when the API cannot be reached. Same as reposwarm-api src/providers.json
// (agreed model table, API-4), `anthropic` column.
export const FALLBACK_MODEL_CHOICES: ModelChoices = {
  options: [
    { alias: 'sonnet', id: 'claude-sonnet-5-5' },
    { alias: 'opus', id: 'claude-opus-5-5' },
    { alias: 'haiku', id: 'claude-haiku-5-5' },
    { alias: 'fable', id: 'claude-fable-5-2' },
    { alias: 'sonnet-4.6', id: 'claude-sonnet-4-6' },
    { alias: 'opus-4.6', id: 'claude-opus-4-6' },
  ],
  defaultId: DEFAULT_MODEL_ID,
}

// Reads the model list for MODEL_PROVIDER from a /v1/providers bundle.
// Returns the fallback when the bundle has no usable list.
export function modelChoicesFromBundle(bundle: ProvidersFile | null | undefined): ModelChoices {
  const provider = bundle?.providers?.[MODEL_PROVIDER]
  const models = provider?.models
  if (!models || typeof models !== 'object' || Array.isArray(models)) return FALLBACK_MODEL_CHOICES

  const options = Object.entries(models)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
    .map(([alias, id]) => ({ alias, id }))
  if (options.length === 0) return FALLBACK_MODEL_CHOICES

  // defaultModel is an alias ("sonnet"); accept a full ID too.
  const wanted = provider?.defaultModel
  const def = options.find(o => o.alias === wanted) ?? options.find(o => o.id === wanted) ?? options[0]
  return { options, defaultId: def.id }
}
