const assert = require('node:assert/strict');
const { test } = require('node:test');

const { buildModelOptions, isSwissModel, isSwissOnly } = require('../dist/nodes/aineo/models.js');

const GATEWAY_IDS = [
	'aineo-ext/gemini-flash',
	'aineo-ext/claude-haiku',
	'aineo-phx/apertus',
	'aineo-ext/gpt-4o-mini',
	'aineo-info/qwen3',
	'aineo-ext/mistral-large',
	'aineo-info/qwen3-embedding',
	'aineo-ext/whisper-large-v3',
	'aineo-phx/flix-swissgerman',
];

test('only the Swiss providers count as Swiss', () => {
	assert.equal(isSwissModel('aineo-info/qwen3'), true);
	assert.equal(isSwissModel('aineo-phx/apertus'), true);

	for (const id of [
		'aineo-ext/gpt-4o-mini',
		'gpt-4o',
		'AINEO-INFO/qwen3',
		' aineo-info/qwen3',
		'aineo-info-mirror/qwen3',
		'aineo-information/qwen3',
		'aineo-info',
		'',
	]) {
		assert.equal(isSwissModel(id), false, `"${id}" must not count as Swiss`);
	}
});

test('Switzerland Only is off only for a clear "off"', () => {
	for (const off of [false, 'false', ' False ']) {
		assert.equal(isSwissOnly(off), false, `${JSON.stringify(off)} must turn it off`);
	}
	for (const on of [true, 'true', '', 'yes', 0, 1, null, undefined, {}]) {
		assert.equal(isSwissOnly(on), true, `${JSON.stringify(on)} must keep it on`);
	}
});

test('the model list is grouped Swiss first and hides non-chat models', () => {
	const options = buildModelOptions(GATEWAY_IDS, false);

	assert.deepEqual(
		options.map((option) => option.value),
		[
			'aineo-phx/apertus',
			'aineo-info/qwen3',
			'aineo-ext/gpt-4o-mini',
			'aineo-ext/claude-haiku',
			'aineo-ext/gemini-flash',
			'aineo-ext/mistral-large',
		],
	);
	assert.equal(options[0].name, 'aineo Schweizer Modelle · apertus (Phoeniqs)');
	assert.equal(options[5].name, 'Other · mistral-large');
});

test('with Switzerland Only the model list holds Swiss chat models only', () => {
	const options = buildModelOptions(GATEWAY_IDS, true);

	assert.deepEqual(
		options.map((option) => option.value),
		['aineo-phx/apertus', 'aineo-info/qwen3'],
	);
});
