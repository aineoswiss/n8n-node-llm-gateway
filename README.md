# n8n-nodes-aineo

An [n8n](https://n8n.io) community node for the **aineo LLM Gateway**.

The **aineo** node sends a prompt to a chat model on the gateway and returns the model's answer as the node output. Use it anywhere in a workflow where you need text generated, summarized, translated or classified.

- Pick a model from a dropdown that is loaded live from the gateway (chat models only, grouped by provider).
- Optional system message, temperature and maximum number of tokens.
- One request per input item, so it works on lists of items out of the box.
- Optional **Switzerland only** mode that limits the node to the aineo Swiss Models, hosted in Switzerland.

## Installation

On a self-hosted n8n instance:

1. Go to **Settings > Community Nodes**.
2. Click **Install**.
3. Enter `n8n-nodes-aineo` and confirm.

The **aineo** node then appears in the nodes panel. See the [n8n community nodes docs](https://docs.n8n.io/integrations/community-nodes/installation/) for more details.

On n8n 3, an instance only installs community nodes that n8n has verified, unless its administrator allows others. Until this node is verified, set the environment variable `N8N_UNVERIFIED_PACKAGES_ENABLED=true` on the n8n instance and restart it. Without it, the installation stops with `Package n8n-nodes-aineo is not vetted for installation`.

## Credentials

1. In n8n, go to **Credentials > Add credential** and choose **Aineo API**.
2. Paste your aineo **API Key**.
3. Optionally turn on **Switzerland Only** (see below).
4. Click **Save**. n8n tests the connection by listing the models available to your key.

The gateway URL (`https://llm-gateway.aineo.app/v1`) is built in, so there is nothing else to configure.

### Switzerland only

When **Switzerland Only** is on:

- the **Model** dropdown shows only the **aineo Swiss Models**, hosted in Switzerland by Infomaniak and Phoeniqs;
- a model id typed through an expression, or a non-Swiss model saved before the option was turned on, is blocked before any request is sent, with the error `Model "<id>" is not one of the aineo Swiss Models`;
- when you open the node, a saved non-Swiss model is marked as not supported in the Model field.
- if the toggle is filled by an expression, only `false` turns it off. Any other result, including an empty one, keeps Switzerland Only on.

Use this when your data must stay in Switzerland. Two things are outside the aineo node:

- **HTTP Request node.** n8n lets any credential that adds an auth header be used in its HTTP Request and GraphQL nodes, which do not apply the Switzerland Only filter. To block that, set **Allowed HTTP Request Domains** to **None** in the same credential. The aineo node keeps working.
- **The API key itself.** Switzerland Only is a setting of the credential: anyone who can edit the credential can turn it off, and the key still has access to every model on the gateway. To enforce Swiss-only use for a key, also limit that key's models in the gateway.

## Usage

Node parameters:

| Parameter | Required | Description |
|---|---|---|
| Model | yes | The model to use. Models are grouped and shown as `group · model`, in this order: **aineo Swiss Models** (hosted in Switzerland, with the host in brackets: Infomaniak or Phoeniqs), **OpenAI**, **Anthropic**, **Google / Gemini**, then **Other** for anything else. Non-chat models (embeddings, speech, rerankers, image generation) are not listed. You can also set a model id with an expression, e.g. `aineo-phx/apertus`. |
| Prompt | yes | The user message. Usually an expression such as `{{ $json.text }}`. |
| System Message | no | Instructions that set how the model behaves. |
| Options > Temperature | no | 0 to 2. Lower is more focused, higher is more varied. |
| Options > Maximum Number of Tokens | no | Upper limit for the length of the answer. |

Each input item produces one output item:

```json
{
  "response": "n8n: Visual workflow automation for apps and APIs.",
  "model": "aineo-phx/apertus",
  "usage": { "prompt_tokens": 59, "completion_tokens": 13, "total_tokens": 72 },
  "finish_reason": "stop"
}
```

The `response` has no whitespace around it. An answer that is cut off by **Maximum Number of Tokens** is returned as far as it got, with `"finish_reason": "length"`.

Example workflows are in [`examples/`](examples): [`aineo-summarize-items.json`](examples/aineo-summarize-items.json) summarizes a list of texts, and [`aineo-batches-rate-limit.json`](examples/aineo-batches-rate-limit.json) processes many items within the rate limit. Import one with **Workflows > Import from File** and select your aineo credential on the aineo node.

### Errors

| Situation | Message |
|---|---|
| Wrong API key | `Invalid aineo API key` |
| Too many requests | `Rate limit reached on your aineo plan, try again in a minute` |
| Model not allowed for the key, or unknown | `Model not available for this API key` |
| The gateway answers without a result | `aineo gateway returned no answer` |
| Any other gateway error | `aineo gateway returned HTTP <status>` |
| The token limit ran out before the model answered. This happens with models that think before they answer and a low **Maximum Number of Tokens** | `The model reached the token limit before it answered (item N)` |
| Prompt is empty (for example an expression that gives no text) | `The prompt is empty (item N)`, and no request is sent |
| Switzerland Only is on and the model is not one of the aineo Swiss Models | `Model "…" is not one of the aineo Swiss Models`, and no request is sent |

The error details in n8n show the reason given by the gateway.

Turn on **Settings > On Error > Continue** on the node to keep the workflow running; failed items then output `{ "error": "<message>", "description": "<reason>" }`, where `description` is left out if there is no further detail.

## Rate limits

How many requests your API key can make per minute depends on your aineo plan. For example, a key limited to 5 requests per minute can answer 5 items per minute. The node makes **one request per input item**. Loading the Model dropdown and testing the credential also count as requests.

If a run goes over the limit, the node stops with `Rate limit reached on your aineo plan, try again in a minute`. The items that were already answered are lost with it, so plan for the limit when you process many items.

**Recommended: send the items in batches.** Put a **Loop Over Items** node in front of the aineo node with **Batch Size** set to your plan's per-minute limit, and a **Wait** node of 60 seconds after the aineo node that loops back. The workflow then stays under the limit and collects every answer on the loop's **done** output. A ready-to-import example is in [`examples/aineo-batches-rate-limit.json`](examples/aineo-batches-rate-limit.json). It uses batches of 5, so change **Batch Size** to match your plan.

Other options:

- **Settings > On Error > Continue** keeps the answers that worked. Items over the limit output `{ "error": "..." }` and you can run them again later.
- **Settings > Retry On Fail** only helps with an occasional 429 on very small batches. n8n waits at most 5 seconds between tries (larger values are capped) and allows at most 5 tries. Each try also re-sends **all** items of the node, so it cannot get a large batch under a per-minute limit.

## Compatibility

Tested with n8n 1.123.103 (latest 1.x) and n8n 2.48.7.

## Releasing

Releases are published to npm by GitHub Actions, not from a computer. n8n requires this for community nodes: the package then carries an npm provenance statement that links it to this repository and commit.

One-time setup:

1. Make the repository public. npm does not accept a provenance statement from a private repository.
2. For the first release, create a granular access token on npmjs.com that may publish packages, and save it as the repository secret `NPM_TOKEN`.
3. After the first release, open the package settings on npmjs.com and add this repository as a **Trusted Publisher**, with the workflow filename `publish.yml` and `npm publish` as an allowed action. Then delete the token and the `NPM_TOKEN` secret.

The first release publishes the version that is already in `package.json`. Push its tag from an up-to-date `main` branch:

```bash
git tag 0.1.0
git push origin 0.1.0
```

For every later release, run this on an up-to-date `main` branch:

```bash
npm run release
```

It checks and builds the package, asks for the new version, updates `CHANGELOG.md`, and pushes a release commit and a version tag.

In both cases the tag starts the [publish workflow](.github/workflows/publish.yml), which builds, tests and publishes the package. Confirm that the new version is live:

```bash
npm view n8n-nodes-aineo version
```

It can then be installed in n8n through **Settings > Community Nodes**.

## License

[MIT](LICENSE.md), Copyright (c) 2026 aineo
