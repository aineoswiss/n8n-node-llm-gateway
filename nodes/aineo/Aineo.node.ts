import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';

import { GATEWAY_BASE_URL } from '../../credentials/aineoApi.credentials';
import { SWISS_GROUP, SWISS_PROVIDERS } from './constants';
import { buildModelOptions, isSwissModel, isSwissOnly } from './models';

interface GatewayResponse {
	statusCode: number;
	body: IDataObject;
}

interface ChatCompletion {
	model?: string;
	usage?: IDataObject;
	choices?: Array<{ message?: { content?: string | null }; finish_reason?: string | null }>;
}

/**
 * An expression can fill a text field with any type. Text stays as is, a missing value becomes
 * empty text, and anything else is written out (objects as JSON).
 */
function toText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (value === undefined || value === null) return '';
	return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Sends a request to the gateway and returns status + body without throwing on HTTP errors. */
async function gatewayRequest(
	context: IExecuteFunctions | ILoadOptionsFunctions,
	options: Omit<IHttpRequestOptions, 'url'> & { path: string },
): Promise<GatewayResponse> {
	const { path, ...rest } = options;
	const response = (await context.helpers.httpRequestWithAuthentication.call(context, 'aineoApi', {
		...rest,
		url: `${GATEWAY_BASE_URL}${path}`,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as { statusCode: number; body: unknown };

	let body = response.body;
	if (typeof body === 'string') {
		try {
			body = JSON.parse(body);
		} catch {
			body = { message: body };
		}
	}
	return { statusCode: response.statusCode, body: (body ?? {}) as IDataObject };
}

/** Maps a gateway response that carries no answer to a NodeApiError with a clear message. */
function toApiError(
	context: IExecuteFunctions | ILoadOptionsFunctions,
	{ statusCode, body }: GatewayResponse,
	itemIndex?: number,
): NodeApiError {
	const gatewayError = (body.error ?? {}) as IDataObject;
	const gatewayMessage =
		typeof gatewayError.message === 'string' ? gatewayError.message : JSON.stringify(body);
	// A 404 without a gateway error object comes from something in front of the gateway, not
	// from the model lookup.
	const isModelError =
		(statusCode === 404 && body.error !== undefined) ||
		(statusCode === 403 &&
			(gatewayError.param === 'model' || String(gatewayError.type ?? '').includes('model')));

	let message: string;
	if (statusCode === 401) {
		message = 'Invalid aineo API key';
	} else if (statusCode === 429) {
		message = 'Rate limit reached on your aineo plan, try again in a minute';
	} else if (isModelError) {
		message = 'Model not available for this API key';
	} else if (statusCode < 400) {
		message = 'aineo gateway returned no answer';
	} else {
		message = `aineo gateway returned HTTP ${statusCode}`;
	}

	return new NodeApiError(context.getNode(), body as JsonObject, {
		message,
		description: gatewayMessage,
		httpCode: String(statusCode),
		itemIndex,
	});
}

export class Aineo implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'aineo',
		name: 'aineo',
		icon: { light: 'file:aineo.svg', dark: 'file:aineo.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["model"]}}',
		description: 'Send a prompt to a model on the aineo LLM Gateway and get the response',
		defaults: {
			name: 'aineo',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'aineoApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Message a Model',
						value: 'message',
						action: 'Message a model',
						description: 'Send a prompt to a chat model and return its response',
					},
				],
				default: 'message',
			},
			{
				displayName: 'Model Name or ID',
				name: 'model',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getModels',
				},
				required: true,
				default: '',
				description:
					'The model to use. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				hint: 'With Switzerland Only on in the credential, only the aineo Schweizer Modelle are listed and allowed.',
			},
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				placeholder: 'e.g. Summarize this text in one sentence',
				description: 'The user message sent to the model',
			},
			{
				displayName: 'System Message',
				name: 'systemMessage',
				type: 'string',
				typeOptions: { rows: 2 },
				default: '',
				placeholder: 'e.g. You are a helpful assistant',
				description: 'Optional instructions that set how the model behaves',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Maximum Number of Tokens',
						name: 'maxTokens',
						type: 'number',
						typeOptions: { minValue: 1 },
						default: 1024,
						description: 'The maximum number of tokens to generate in the response',
					},
					{
						displayName: 'Temperature',
						name: 'temperature',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 2, numberPrecision: 1 },
						default: 0.7,
						description:
							'Controls randomness. Lower values give more focused answers, higher values more varied ones.',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const credentials = await this.getCredentials('aineoApi');
				const response = await gatewayRequest(this, { method: 'GET', path: '/models' });
				if (response.statusCode >= 400) {
					throw toApiError(this, response);
				}
				const data = (response.body.data ?? []) as Array<{ id?: unknown }>;
				const ids = data
					.map((model) => model.id)
					.filter((id): id is string => typeof id === 'string');
				return buildModelOptions(ids, isSwissOnly(credentials.swissOnly));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('aineoApi');
		const swissOnly = isSwissOnly(credentials.swissOnly);

		for (let i = 0; i < items.length; i++) {
			try {
				const model = String(this.getNodeParameter('model', i) ?? '').trim();
				const prompt = toText(this.getNodeParameter('prompt', i));
				const systemMessage = toText(this.getNodeParameter('systemMessage', i, ''));
				const options = this.getNodeParameter('options', i, {}) as {
					temperature?: number;
					maxTokens?: number;
				};

				if (!model) {
					throw new NodeOperationError(this.getNode(), 'Select a model', { itemIndex: i });
				}
				if (!prompt.trim()) {
					throw new NodeOperationError(this.getNode(), `The prompt is empty (item ${i + 1})`, {
						itemIndex: i,
						description:
							'The Prompt field, or the expression that fills it, gave empty text for this item. No request was sent to aineo.',
					});
				}
				if (swissOnly && !isSwissModel(model)) {
					throw new NodeOperationError(
						this.getNode(),
						`Model "${model}" is not one of the ${SWISS_GROUP}`,
						{
							itemIndex: i,
							description: `The credential has "Switzerland Only" turned on, so only ${SWISS_GROUP} (${Object.values(SWISS_PROVIDERS).join(', ')}) can be used. Pick one of these models or turn the option off. No request was sent to aineo.`,
						},
					);
				}

				const messages: IDataObject[] = [];
				if (systemMessage.trim()) {
					messages.push({ role: 'system', content: systemMessage });
				}
				messages.push({ role: 'user', content: prompt });

				const body: IDataObject = { model, messages };
				if (options.temperature !== undefined) body.temperature = options.temperature;
				if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;

				const response = await gatewayRequest(this, {
					method: 'POST',
					path: '/chat/completions',
					body,
				});
				const completion = response.body as ChatCompletion;
				const choice = completion.choices?.[0];
				if (response.statusCode >= 400 || !choice) {
					throw toApiError(this, response, i);
				}

				// Some models put blank lines or a space in front of the answer.
				const answer = toText(choice.message?.content).trim();
				if (!answer && choice.finish_reason === 'length') {
					throw new NodeOperationError(
						this.getNode(),
						`The model reached the token limit before it answered (item ${i + 1})`,
						{
							itemIndex: i,
							description:
								'Models that think before they answer spend tokens on thinking first. Raise Maximum Number of Tokens in Options, or remove it.',
						},
					);
				}

				returnData.push({
					json: {
						response: answer,
						model: completion.model ?? model,
						usage: completion.usage ?? {},
						finish_reason: choice.finish_reason ?? null,
					},
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					const { message, description } = error as Error & { description?: string | null };
					returnData.push({
						json: description ? { error: message, description } : { error: message },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError || error instanceof NodeOperationError) {
					// Already an n8n error with a clear message: pass it through unchanged.
					const nodeError: NodeApiError | NodeOperationError = error;
					throw nodeError;
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
