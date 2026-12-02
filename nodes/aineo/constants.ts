/**
 * Editable lists for the aineo node.
 *
 * A model id from the gateway looks like `<provider>/<model>`, e.g. `aineo-phx/apertus`.
 * The provider is everything before the first `/`. External models use the `aineo-ext/`
 * prefix or no prefix at all.
 */

/** Separator between provider and model name in gateway model ids. */
export const PROVIDER_SEPARATOR = '/';

/**
 * Swiss-hosted providers. Their models form the "aineo Schweizer Modelle" group, and they are
 * the only models shown when the credential has "Switzerland Only" turned on.
 * The value is the host name shown next to each model in the dropdown.
 */
export const SWISS_PROVIDERS: Record<string, string> = {
	'aineo-info': 'Infomaniak',
	'aineo-phx': 'Phoeniqs',
};

/** Name of the dropdown group for Swiss-hosted models. */
export const SWISS_GROUP = 'aineo Schweizer Modelle';

/**
 * Groups for external models, in dropdown order. A model goes to the first group whose pattern
 * matches its name (the part after the prefix). Models that match no group go to OTHER_GROUP.
 */
export const EXTERNAL_GROUPS: Array<{ name: string; pattern: RegExp }> = [
	{ name: 'OpenAI', pattern: /^(gpt|o\d)/i }, // gpt-* and the o-series (o1, o3, o4-mini, ...)
	{ name: 'Anthropic', pattern: /^claude/i },
	{ name: 'Google / Gemini', pattern: /^gemini/i },
];

/** Group for models that fit no other group. Always shown last. */
export const OTHER_GROUP = 'Other';

/**
 * Model ids matching any of these patterns are not chat models and are hidden from the Model list.
 */
export const NON_CHAT_MODEL_PATTERNS: RegExp[] = [
	/embed/i, // embeddings, e.g. qwen3-embedding
	/whisper/i, // speech-to-text
	/flix-swissgerman/i, // Swiss German speech model
	/rerank/i, // rerankers, e.g. bge-reranker
	/nano-banana/i, // image generation
	/dall-e|gpt-image|imagen|flux|stable-diffusion/i, // other image models, in case they are added
	/tts|transcri/i, // other audio models, in case they are added
];
