# AI Pine Script Auditor GitHub Action 📊

[![Marketplace](https://img.shields.io/badge/GitHub-Marketplace-purple?logo=github)](https://github.com/marketplace/actions/ai-pine-script-auditor)
[![Release](https://img.shields.io/github/v/release/AKzar1el/ai-pinescript-auditor)](https://github.com/AKzar1el/ai-pinescript-auditor/releases)
[![License](https://img.shields.io/github/license/AKzar1el/ai-pinescript-auditor)](https://github.com/AKzar1el/ai-pinescript-auditor/blob/main/LICENSE)
[![Stars](https://img.shields.io/github/stars/AKzar1el/ai-pinescript-auditor?style=social)](https://github.com/AKzar1el/ai-pinescript-auditor/stargazers)

Automatically audits **TradingView Pine Script indicators and strategies** for security exploits, repainting biases, logic bugs, and handles automated migrations to the latest **Pine Script v6** syntax using Gemini AI on every Pull Request.

## 📸 PR Audit Preview

Here is an example of the structured security report posted directly as a comment on your Pull Request:

> ### 📊 AI Pine Script Auditor Report for `strategies/SuperTrend.pine`
> 
> | Severity | Issue | Recommendation |
> | :--- | :--- | :--- |
> | 🔴 **CRITICAL** | **Repainting Bug** inside `request.security()` | Found `lookahead = barmerge.lookahead_on`. This causes the backtester to cheat by using future prices, leading to unrealistic profits. Remove the lookahead flag or replace it with `barmerge.lookahead_off`. |
> | 🟡 **MEDIUM** | Deprecated v4 syntax detected (`study(...)`) | Replace `study()` with the modern `indicator()` or `strategy()` declaration wrapper conforming to Pine Script v6. |
> | 🟢 **INFO** | Style: Legacy `input` function | Upgrade `input(true, "Show EMAs")` to `input.bool(true, "Show EMAs")` to follow namespace formatting. |

## How It Works
Whenever a Pull Request is opened or synchronized containing `.pine` or `.pinescript` files, this Action:
1.  Scans the Pine Script code files.
2.  Audits the code for repainting exploits, backtest cheats, or execution bugs.
3.  Upgrades old Pine Script code (v4/v5) to the latest **v6 standards** automatically.
4.  Comments the detailed report and upgraded code blocks directly on the Pull Request.

## Key Audits Performed
*   **Version v6 Migration**: Detects outdated syntax and upgrades to the v6 standard.
*   **Repainting / Lookahead Verification**: Scans for `lookahead = barmerge.lookahead_on` inside `request.security` which causes indicators to display future data (cheating on historical backtests but failing in live execution).
*   **Trading Strategy Logic**: Checks for entry/exit loops, order sizing anomalies, and webhook/alert configurations.

## Setup Instructions

### 1. Save Gemini API Key to Secrets
Obtain a Gemini API key and add it to your GitHub repository secrets as `GEMINI_API_KEY`.

### 2. Configure Action Workflow
Create a workflow file in your repository at `.github/workflows/pine-audit.yml`:

```yaml
name: Pine Script Audit
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  audit:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      issues: write
    steps:
      - name: Checkout Code
        uses: actions/checkout@v4

      - name: Run AI Pine Script Audit
        uses: AKzar1el/ai-pinescript-auditor@main
        with:
          gemini-api-key: ${{ secrets.GEMINI_API_KEY }}
```

## Contributing
Feedback and Pull Requests are welcome to help improve trading safety!

---

*If you find this project helpful, please consider leaving a ⭐ to support open-source Pine Script tooling!*
