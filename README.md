# AI Pine Script Auditor GitHub Action 📊

Automatically audits **TradingView Pine Script indicators and strategies** for security exploits, repainting biases, logic bugs, and handles automated migrations to the latest **Pine Script v6** syntax using Gemini AI on every Pull Request.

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
