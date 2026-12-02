import type { INodePropertyOptions } from 'n8n-workflow';

import {
	EXTERNAL_GROUPS,
	NON_CHAT_MODEL_PATTERNS,
	OTHER_GROUP,
	PROVIDER_SEPARATOR,
	SWISS_GROUP,
	SWISS_PROVIDERS,
} from './constants';

/** Dropdown group order: Swiss models first, then the external groups, then Other. */
const GROUP_ORDER = [SWISS_GROUP, ...EXTERNAL_GROUPS.map((group) => group.name), OTHER_GROUP];

/** Provider = part of the model id before the first separator. Ids without a separator have no provider. */
export function getProvider(modelId: string): string {
	const index = modelId.indexOf(PROVIDER_SEPARATOR);
	return index === -1 ? '' : modelId.slice(0, index);
}

function getModelName(modelId: string): string {
	const index = modelId.indexOf(PROVIDER_SEPARATOR);
	return index === -1 ? modelId : modelId.slice(index + 1);
}

export function isChatModel(modelId: string): boolean {
	return !NON_CHAT_MODEL_PATTERNS.some((pattern) => pattern.test(modelId));
}

export function isSwissModel(modelId: string): boolean {
	return Object.prototype.hasOwnProperty.call(SWISS_PROVIDERS, getProvider(modelId));
}

/**
 * Reads the credential's Switzerland Only setting. It is a restriction, so only a clear "off"
 * turns it off: false, or the text "false" from an expression. Any other value keeps it on.
 */
export function isSwissOnly(value: unknown): boolean {
	if (typeof value === 'string') return value.trim().toLowerCase() !== 'false';
	return value !== false;
}

/** The dropdown group a model belongs to. */
export function getModelGroup(modelId: string): string {
	if (isSwissModel(modelId)) return SWISS_GROUP;
	const name = getModelName(modelId);
	return EXTERNAL_GROUPS.find((group) => group.pattern.test(name))?.name ?? OTHER_GROUP;
}

/**
 * Turns the ids from GET /models into dropdown options: chat models only, grouped in GROUP_ORDER,
 * then sorted by model name. Swiss models also show their host, e.g. "apertus (Infomaniak)".
 */
export function buildModelOptions(modelIds: string[], swissOnly: boolean): INodePropertyOptions[] {
	return [...new Set(modelIds)]
		.filter(isChatModel)
		.filter((id) => !swissOnly || isSwissModel(id))
		.map((id) => {
			const group = getModelGroup(id);
			const host = SWISS_PROVIDERS[getProvider(id)];
			const name = getModelName(id);
			return { id, group, name, label: host ? `${name} (${host})` : name };
		})
		.sort(
			(a, b) =>
				GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
				a.name.localeCompare(b.name) ||
				a.label.localeCompare(b.label),
		)
		.map(({ id, group, label }) => ({
			name: `${group} · ${label}`,
			value: id,
			description: id,
		}));
}
