# Connect a model

Each villager can use a different provider. Keep Croft running while a sign-in tab is open.

If you started Croft with `npx croft-town`, the official sign-in tools for ChatGPT, GitHub Copilot and Qwen Code are a separate download, because each one is large. Run the matching command once in another terminal, then sign in:

```sh
npx croft-town add chatgpt
npx croft-town add copilot
npx croft-town add qwen
```

A source checkout already includes them. Settings that go in `.env` belong in `~/.croft/.env` with `npx`, or in the repository root with a source checkout.

## Use your ChatGPT plan

Run Croft on the same computer as your browser, not in Docker. The official [Codex app server](https://developers.openai.com/codex/app-server/) manages a separate sign-in for Croft.

1. Open **Settings → Subscription** and select **Mayor & Primary Coder**, **All villagers** or a single role.
2. Choose **Sign in with ChatGPT**. Finish authentication on OpenAI’s site and return to Croft. If the browser blocks the window, use **Open ChatGPT sign-in**.
3. Click **Use ChatGPT for selection**, review the available model and choose **Save settings**.

[ChatGPT plan limits](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) apply, including on Plus. Croft records Codex tokens separately from API spend. Plan credits, paid resets and subscription fees are outside those estimates. A failed plan request blocks the task. Croft never silently switches it to an API key. To disconnect, choose **Sign out** in the Subscription tab. The desktop Codex account is separate.

## Other accounts and subscriptions

Choose a **Subscription provider** in Settings. Pick a role, connect, select an available model and save. Browser sign-ins run locally. Keep Croft running while the login tab is open.

| Connection                                                                                     | Setup and billing                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GitHub Copilot](https://github.com/microsoft/copilot-sdk/blob/main/docs/auth/authenticate.md) | Choose **Sign in with GitHub Copilot**, open GitHub and enter the displayed code. Croft uses the SDK and the system credential store (Windows Credential Manager, macOS Keychain or a Linux keyring). The Copilot command line tool uses the same store, so signing out of Croft or switching accounts can also sign out that tool if both use the same GitHub account. Model availability, credits and any overages depend on your account. |
| Claude                                                                                         | **Claude · plan options** checks GitHub Copilot or OpenCode Go for available Claude chat models. Alternatively use Anthropic API or OpenRouter credits. [Anthropic’s authentication rules](https://code.claude.com/docs/en/legal-and-compliance) prevent routing Croft’s requests through Claude Free, Pro, Max or Ultra credentials.                                                                                                        |
| [Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/)              | Sign in with a Qwen Plus or Pro account through the official Qwen Code runtime. Select a model from that plan. The Qwen API connection is separate.                                                                                                                                                                                                                                                                                          |
| Gemini, Grok, Kimi and DeepSeek                                                                | Choose the family in **Subscription** to check supported plan catalogs. Availability varies. [Eligible Google AI members](https://developers.google.com/profile/help/benefits) can also apply Cloud credits to Gemini API usage. The API may bill beyond those credits. [Kimi Code](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html) restricts unattended automation.                                                  |
| [NanoGPT Pro](https://nano-gpt.com/support)                                                    | Choose Subscription only in the provider’s key options. Croft uses the subscription endpoints for both discovery and chat.                                                                                                                                                                                                                                                                                                                   |
| Other compatible plan                                                                          | For an officially supported automation plan, set `CROFT_PLAN_URL` to its trusted OpenAI-compatible base URL and restart. Use a dedicated plan key. Never reuse this key after changing the host. Check provider quotas and billing.                                                                                                                                                                                                          |
| [OpenCode Go](https://opencode.ai/docs/go/)                                                    | Use your Go workspace key for coding tasks. Croft sends a client name and an opaque session ID per chat channel. Disable **Use balance** in OpenCode if you want requests to stop at plan limits.                                                                                                                                                                                                                                            |
| [Synthetic](https://dev.synthetic.new/docs/api/overview)                                       | Use your subscription key, load models and choose one included in your plan. Provider quotas and any provider-side overages apply.                                                                                                                                                                                                                                                                                                           |
| [MiniMax M Plan](https://platform.minimax.io/docs/token-plan/quickstart)                       | Use your dedicated M Plan key. Enter a model ID if the plan endpoint has no catalog. Only use a plan key here, since Croft excludes this connection from API spend.                                                                                                                                                                                                                                                                          |
| [Ollama Cloud](https://docs.ollama.com/cloud)                                                  | Run `ollama signin` on the host, pull a cloud model in Ollama, then load models in Croft. Local and cloud models share the local Ollama endpoint. Selecting a cloud model sends prompts off the computer.                                                                                                                                                                                                                                    |
| [OpenRouter](https://openrouter.ai/docs/guides/overview/auth/oauth)                            | In **API & local**, choose OpenRouter and sign in through the browser or paste an API key. Authorization saves a dedicated key in the local vault. Load models and set rates. OpenRouter credits are billed separately.                                                                                                                                                                                                                      |

Sign out in the corresponding subscription panel. **Forget saved key** removes a local OpenRouter key. Revoke remote grants in the provider’s own dashboard. If an API key is configured in the environment it remains available after removing the saved key. Never paste cookies, login tokens or account passwords into Croft.

## Bring one API key

1. Create a key in the [OpenAI dashboard](https://platform.openai.com/api-keys) or [Claude Console](https://platform.claude.com/keys/api-keys). Use a dedicated key with model listing and inference access.
2. Open **Settings → API & local**, choose a provider and the desired roles, paste the key, then select **Connect & load models**. This saves the encrypted key immediately.
3. Select a chat model from the list or enter its ID. Change a single villager later via the sliders in **Villagers**. Try **Prefer JSON tools** for models without native tool support.
4. Set input and output prices per million tokens using [OpenAI pricing](https://openai.com/api/pricing/) or [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing). The initial $3 and $15 values are editable example rates. Check limits for **Whole town**, **Mayor** and **Primary Coder**, then **Save settings**.
5. Send the hello-world request again. The cost display uses the configured rates and reported usage. One reply can use up to 8,192 output tokens, or 12,000 for website code, including the model’s hidden thinking. Croft asks for little thinking where the provider supports that. Providers may charge for requests you interrupt.

Alternatively copy `.env.example` to `.env` and set a key there. Leave the key field empty when loading models. A key saved through Settings takes precedence.

## API and local options

Choose OpenAI, Anthropic, xAI, Gemini, DeepSeek, Qwen, Kimi or OpenRouter. The Qwen option uses the international endpoint. For local Ollama, start the model server at `127.0.0.1:11434`, download a model with `ollama pull` and its name from the [Ollama library](https://ollama.com/library), then choose **Ollama** and load models. Croft has been tried for real with `gemma4:26b`, an 18 GB download that used about 20 GB of graphics memory. Its very first reply took about two minutes while the model loaded, and later short ones about four seconds. For a trusted custom server set CROFT_COMPATIBLE_URL (including the API version path) and optionally COMPATIBLE_API_KEY in .env, restart Croft and select **OpenAI-compatible**. Only HTTPS and loopback HTTP are supported for custom servers.
