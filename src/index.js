import core from '@actions/core';
import github from '@actions/github';

async function auditPineScript(filename, content, apiKey, model, customPrompt) {
  let prompt = `You are a TradingView Pine Script expert and security auditor.
Analyze the following Pine Script code for:
1. **Pine Script v6 Migration**: Check if the script is running an older version (like // @version=4 or // @version=5). If so, provide the fully migrated code conforming to the latest Pine Script v6 standards (e.g., using correct input functions, namespace conventions, and request.security behavior).
2. **Repainting & Lookahead Bias**: Inspect the code for potential "repainting" issues where indicators look into future data (specifically check if request.security uses barmerge.lookahead_on incorrectly). If found, flag it as a CRITICAL issue since it compromises backtest results.
3. **Strategy & Alert Logic**: Audit the logic for entry/exit signals, leverage handling, and alert setups to find execution logic bugs.

Format your response in professional Markdown. Use clear headings for issues found:
- **Severity Levels**: CRITICAL, HIGH, MEDIUM, LOW, INFO.
- **Issue**: Short description.
- **Recommendation**: How to resolve the issue.

Provide the full upgraded v6 code block at the end if migration was needed.

File to audit: ${filename}

Code:
\`\`\`pinescript
${content}
\`\`\`
`;

  if (customPrompt) {
    prompt += `\n\nAdditional Custom Guidelines:\n${customPrompt}`;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  if (!response.ok) {
    throw new Error(`Gemini API returned ${response.status}: ${await response.text()}`);
  }

  const result = await response.json();
  return result.candidates?.[0]?.content?.parts?.[0]?.text || "No Pine Script feedback generated.";
}

function shouldExclude(filename, patternsStr) {
  if (!patternsStr) return false;
  const patterns = patternsStr.split(',').map(p => p.trim()).filter(Boolean);
  return patterns.some(pattern => {
    // Simple glob matching
    const regexStr = '^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$';
    try {
      const regex = new RegExp(regexStr);
      return regex.test(filename) || filename.includes(pattern);
    } catch {
      return filename.includes(pattern);
    }
  });
}

async function run() {
  try {
    const githubToken = core.getInput('github-token');
    const geminiApiKey = core.getInput('gemini-api-key');
    const excludePaths = core.getInput('exclude-paths');
    const geminiModel = core.getInput('gemini-model') || 'gemini-1.5-pro';
    const customPrompt = core.getInput('custom-prompt');

    const octokit = github.getOctokit(githubToken);
    const context = github.context;

    if (!context.payload.pull_request) {
      core.info("This action only runs on pull request events.");
      return;
    }

    const prNumber = context.payload.pull_request.number;
    const owner = context.repo.owner;
    const repo = context.repo.repo;

    core.info(`Fetching files changed in PR #${prNumber}...`);
    const { data: files } = await octokit.rest.pulls.listFiles({
      owner,
      repo,
      pull_number: prNumber
    });

    const isPineScript = (filename) => {
      const ext = filename.substring(filename.lastIndexOf('.')).toLowerCase();
      return ext === '.pine' || ext === '.pinescript';
    };
    
    for (const file of files) {
      if (!isPineScript(file.filename) || file.status === 'removed') {
        continue;
      }

      if (shouldExclude(file.filename, excludePaths)) {
        core.info(`Skipping excluded file: ${file.filename}`);
        continue;
      }

      core.info(`Auditing Pine Script: ${file.filename} using model ${geminiModel}...`);

      // Fetch file content
      const { data: fileContentData } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: file.path,
        ref: context.payload.pull_request.head.sha
      });

      const content = Buffer.from(fileContentData.content, 'base64').toString('utf-8');

      try {
        const auditReport = await auditPineScript(file.filename, content, geminiApiKey, geminiModel, customPrompt);

        const commentBody = `### 📊 AI Pine Script Auditor Report for \`${file.filename}\`
        
${auditReport}

*Audited automatically by [AI Pine Script Auditor](https://github.com/${owner}/${repo}) using Gemini AI (${geminiModel}).*
`;

        // Post comment to PR
        await octokit.rest.issues.createComment({
          owner,
          repo,
          issue_number: prNumber,
          body: commentBody
        });

        core.info(`Audit report posted for ${file.filename}`);
      } catch (err) {
        core.error(`Failed to audit ${file.filename}: ${err.message}`);
      }
    }

  } catch (error) {
    core.setFailed(error.message);
  }
}

run();
