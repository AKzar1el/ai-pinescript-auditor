# AI Pine Script Auditor

[![CI](https://github.com/AKzar1el/ai-pinescript-auditor/actions/workflows/test.yml/badge.svg)](https://github.com/AKzar1el/ai-pinescript-auditor/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/AKzar1el/ai-pinescript-auditor)](https://github.com/AKzar1el/ai-pinescript-auditor/releases)
[![License](https://img.shields.io/github/license/AKzar1el/ai-pinescript-auditor)](LICENSE)
[![Marketplace](https://img.shields.io/badge/GitHub-Marketplace-purple?logo=github)](https://github.com/marketplace/actions/ai-pine-script-auditor)

A GitHub Action that reviews changed TradingView Pine Script files in pull requests and posts an AI-generated audit report. It looks for potential repainting, lookahead bias, strategy and alert logic errors, and suggests migrations from Pine Script v4/v5 to v6.

## Usage

Save an API key for your chosen provider in the repository's Actions secrets, then add `.github/workflows/pine-audit.yml`:

```yaml
name: Pine Script Audit
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  audit:
    # Fork pull requests generally do not have access to repository secrets.
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - name: Audit Pine Script
        uses: AKzar1el/ai-pinescript-auditor@v1.0.3
        with:
          api-provider: gemini
          api-key: ${{ secrets.GEMINI_API_KEY }}
          model: ${{ vars.PINE_AUDIT_MODEL }}
```

Set `PINE_AUDIT_MODEL` to an available model ID for your provider. Model availability and quotas change independently of this action. The action fetches the PR's source through the GitHub API, so checkout is not required. Use a runner supporting Node.js 24.

## Inputs

| Input | Description |
| --- | --- |
| `github-token` | GitHub token; defaults to `github.token`. |
| `api-provider` | `gemini` (default), `openai`, `anthropic`, `deepseek`, `groq`, or `openrouter`. |
| `api-key` | API key for the selected provider. |
| `model` | Model ID supported by that provider; set explicitly for reproducibility. |
| `exclude-paths` | Comma-separated exclusion patterns. |
| `custom-prompt` | Optional additional review guidelines. |

The legacy `gemini-api-key` and `gemini-model` inputs remain supported.

## Review output

The action comments on changed `.pine` and `.pinescript` files, skipping deleted and excluded files. For example, a review may flag `request.security()` with an unsafe lookahead configuration, suggest updating deprecated `study()` syntax, or identify ordering and alert logic that needs human review. Reports are suggestions, not a proof of correctness or trading performance. The action does not execute Pine Script or automatically change source files.

**Privacy:** changed source files and custom review instructions are sent to the selected external model provider. Use only with code you are authorized to share. Do not expose repository secrets to untrusted pull requests or use `pull_request_target` to run untrusted code. Review model-generated comments and migration suggestions before applying them.

## Development

```sh
corepack pnpm install --frozen-lockfile --ignore-scripts
corepack pnpm run build
corepack pnpm test
```

The checked-in `dist/` folder contains the bundled Action; dependencies are installed from the lockfile for development. Tests use local fixture endpoints and do not require a GitHub token or a live model API key.

MIT licensed. See [LICENSE](LICENSE).
