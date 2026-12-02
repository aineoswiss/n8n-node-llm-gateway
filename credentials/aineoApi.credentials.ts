import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export const GATEWAY_BASE_URL = 'https://llm-gateway.aineo.app/v1';

export class aineoApi implements ICredentialType {
	name = 'aineoApi';

	displayName = 'Aineo API';

	icon: Icon = {
		light: 'file:../nodes/aineo/aineo.svg',
		dark: 'file:../nodes/aineo/aineo.dark.svg',
	};

	documentationUrl =
		'https://github.com/aineoswiss/n8n-node-llm-gateway?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
		},
		{
			displayName: 'Switzerland Only',
			name: 'swissOnly',
			type: 'boolean',
			default: false,
			description:
				'Whether to use only the aineo Schweizer Modelle (hosted in Switzerland by Infomaniak and Phoeniqs). Other models are hidden from the list and blocked at execution.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				// Trim so a key pasted with spaces or line breaks around it still works.
				Authorization: '=Bearer {{String($credentials.apiKey ?? "").trim()}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: GATEWAY_BASE_URL,
			url: '/models',
			method: 'GET',
		},
	};
}
