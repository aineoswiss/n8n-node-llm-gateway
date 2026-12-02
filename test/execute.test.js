const assert = require('node:assert/strict');
const { test } = require('node:test');

const { Aineo } = require('../dist/nodes/aineo/Aineo.node.js');

const NODE = {
	id: '1',
	name: 'aineo',
	type: 'n8n-nodes-aineo.aineo',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const ANSWER = {
	statusCode: 200,
	body: {
		model: 'aineo-info/qwen3',
		usage: { total_tokens: 3 },
		choices: [{ message: { content: 'Grüezi' }, finish_reason: 'stop' }],
	},
};

/**
 * Runs the node for one input item against a fake gateway.
 * Returns the output items (or the thrown error) and the requests that reached the gateway.
 */
async function run({ parameters, response = ANSWER, swissOnly = false, continueOnFail = false }) {
	const requests = [];
	const context = {
		getInputData: () => [{ json: {} }],
		getCredentials: async () => ({ apiKey: 'test', swissOnly }),
		getNode: () => NODE,
		continueOnFail: () => continueOnFail,
		getNodeParameter: (name, _itemIndex, fallback) =>
			name in parameters ? parameters[name] : fallback,
		helpers: {
			async httpRequestWithAuthentication(_credentialType, options) {
				requests.push(options);
				return response;
			},
		},
	};

	try {
		const [items] = await new Aineo().execute.call(context);
		return { items, requests };
	} catch (error) {
		return { error, requests };
	}
}

test('a prompt is answered and linked to its input item', async () => {
	const { items, requests } = await run({
		parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi', systemMessage: 'Be brief' },
	});

	assert.deepEqual(requests[0].body, {
		model: 'aineo-info/qwen3',
		messages: [
			{ role: 'system', content: 'Be brief' },
			{ role: 'user', content: 'Hoi' },
		],
	});
	assert.deepEqual(items, [
		{
			json: {
				response: 'Grüezi',
				model: 'aineo-info/qwen3',
				usage: { total_tokens: 3 },
				finish_reason: 'stop',
			},
			pairedItem: { item: 0 },
		},
	]);
});

test('Switzerland Only blocks a non-Swiss model before any request', async () => {
	for (const swissOnly of [true, 'true', '']) {
		const { error, requests } = await run({
			parameters: { model: 'aineo-ext/gpt-4o-mini', prompt: 'Hoi' },
			swissOnly,
		});

		assert.equal(
			error?.message,
			'Model "aineo-ext/gpt-4o-mini" is not one of the aineo Schweizer Modelle',
		);
		assert.equal(requests.length, 0, `swissOnly=${JSON.stringify(swissOnly)} sent a request`);
	}
});

test('Switzerland Only lets a Swiss model through, and off lets any model through', async () => {
	const swiss = await run({
		parameters: { model: 'aineo-phx/apertus', prompt: 'Hoi' },
		swissOnly: true,
	});
	assert.equal(swiss.requests.length, 1);
	assert.equal(swiss.items[0].json.response, 'Grüezi');

	const external = await run({
		parameters: { model: 'aineo-ext/gpt-4o-mini', prompt: 'Hoi' },
		swissOnly: false,
	});
	assert.equal(external.requests.length, 1);
});

test('a prompt that is not text is sent as text, and a missing one is rejected', async () => {
	const number = await run({ parameters: { model: 'aineo-info/qwen3', prompt: 42 } });
	assert.deepEqual(number.requests[0].body.messages, [{ role: 'user', content: '42' }]);

	const object = await run({ parameters: { model: 'aineo-info/qwen3', prompt: { a: 1 } } });
	assert.deepEqual(object.requests[0].body.messages, [{ role: 'user', content: '{"a":1}' }]);

	for (const prompt of [undefined, null, '   ']) {
		const { error, requests } = await run({ parameters: { model: 'aineo-info/qwen3', prompt } });
		assert.equal(error?.message, 'The prompt is empty (item 1)');
		assert.equal(requests.length, 0);
	}
});

test('a successful status without an answer is an error, not an empty response', async () => {
	const { error } = await run({
		parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi' },
		response: { statusCode: 200, body: { error: { message: 'upstream failed' } } },
	});

	assert.equal(error?.message, 'aineo gateway returned no answer');
	assert.equal(error.description, 'upstream failed');
});

test('whitespace around the answer is removed', async () => {
	const { items } = await run({
		parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi' },
		response: {
			statusCode: 200,
			body: {
				choices: [{ message: { content: '\n\nGrüezi mitenand \n' }, finish_reason: 'stop' }],
			},
		},
	});

	assert.equal(items[0].json.response, 'Grüezi mitenand');
});

test('an answer cut off by the token limit is returned as far as it got', async () => {
	const { items } = await run({
		parameters: { model: 'aineo-phx/llama4', prompt: 'Hoi', options: { maxTokens: 5 } },
		response: {
			statusCode: 200,
			body: { choices: [{ message: { content: 'To find the' }, finish_reason: 'length' }] },
		},
	});

	assert.equal(items[0].json.response, 'To find the');
	assert.equal(items[0].json.finish_reason, 'length');
});

test('a token limit that leaves no answer is an error, not an empty response', async () => {
	for (const content of [null, '', '\n']) {
		const { error } = await run({
			parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi', options: { maxTokens: 5 } },
			response: {
				statusCode: 200,
				body: {
					choices: [
						{ message: { content, reasoning_content: 'Let me think' }, finish_reason: 'length' },
					],
				},
			},
		});

		assert.equal(error?.message, 'The model reached the token limit before it answered (item 1)');
	}
});

test('gateway errors get a clear message and keep the reason', async () => {
	const cases = [
		[401, { error: { message: 'bad key' } }, 'Invalid aineo API key'],
		[
			429,
			{ error: { message: 'slow down' } },
			'Rate limit reached on your aineo plan, try again in a minute',
		],
		[
			403,
			{ error: { message: 'no access', param: 'model' } },
			'Model not available for this API key',
		],
		[404, { error: { message: 'unknown model' } }, 'Model not available for this API key'],
		[400, { error: { message: 'context too long' } }, 'aineo gateway returned HTTP 400'],
	];

	for (const [statusCode, body, message] of cases) {
		const { error } = await run({
			parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi' },
			response: { statusCode, body },
		});

		assert.equal(error?.message, message);
		assert.equal(error.description, body.error.message);
	}
});

test('a 404 that does not come from the gateway is not reported as a model problem', async () => {
	const { error } = await run({
		parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi' },
		response: { statusCode: 404, body: '<html>404 Not Found</html>' },
	});

	assert.equal(error?.message, 'aineo gateway returned HTTP 404');
});

test('On Error > Continue keeps the reason on the failed item', async () => {
	const { items } = await run({
		parameters: { model: 'aineo-info/qwen3', prompt: 'Hoi' },
		response: { statusCode: 400, body: { error: { message: 'context too long' } } },
		continueOnFail: true,
	});

	assert.deepEqual(items, [
		{
			json: { error: 'aineo gateway returned HTTP 400', description: 'context too long' },
			pairedItem: { item: 0 },
		},
	]);
});
