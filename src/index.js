import * as core from '@actions/core';
import * as github from '@actions/github';

async function callLlm(prompt, provider, apiKey, model) {
  let url = "";
  let headers = { "Content-Type": "application/json" };
  let body = {};

  const cleanProvider = provider.toLowerCase().trim();

  if (cleanProvider === "gemini") {
    const targetModel = model || "gemini-1.5-pro";
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
    headers["x-goog-api-key"] = apiKey;
    body = {
      contents: [{ parts: [{ text: prompt }] }]
    };
  } else if (cleanProvider === "anthropic") {
    const targetModel = model || "claude-3-5-sonnet-latest";
    url = "https://api.anthropic.com/v1/messages";
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    body = {
      model: targetModel,
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }]
    };
  } else {
    // OpenAI, DeepSeek, OpenRouter, Groq
    let baseUrl = "https://api.openai.com/v1";
    let targetModel = model;

    if (cleanProvider === "deepseek") {
      baseUrl = "https://api.deepseek.com/v1";
      targetModel = model || "deepseek-chat";
    } else if (cleanProvider === "openrouter") {
      baseUrl = "https://openrouter.ai/api/v1";
      targetModel = model || "meta-llama/llama-3.1-70b-instruct";
    } else if (cleanProvider === "groq") {
      baseUrl = "https://api.groq.com/openai/v1";
      targetModel = model || "llama3-70b-8192";
    } else {
      // Default OpenAI
      targetModel = model || "gpt-4o";
    }

    url = `${baseUrl}/chat/completions`;
    headers["Authorization"] = `Bearer ${apiKey}`;
    body = {
      model: targetModel,
      messages: [{ role: "user", content: prompt }]
    };
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error(`${provider} API returned HTTP ${response.status}`);
  }

  const data = await response.json();

  if (cleanProvider === "gemini") {
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "No response content.";
  } else if (cleanProvider === "anthropic") {
    return data.content?.[0]?.text || "No response content.";
  } else {
    return data.choices?.[0]?.message?.content || "No response content.";
  }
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
    const apiProvider = (core.getInput('api-provider') || 'gemini').toLowerCase().trim();
    if (!['gemini', 'openai', 'anthropic', 'deepseek', 'groq', 'openrouter'].includes(apiProvider)) {
      throw new Error('Unsupported API provider.');
    }
    
    // Support backwards compatibility for gemini-api-key
    const apiKey = core.getInput('api-key') || core.getInput('gemini-api-key');
    if (!apiKey) {
      throw new Error("Missing API Key input.");
    }

    const excludePaths = core.getInput('exclude-paths');
    
    // Support backwards compatibility for gemini-model
    const model = core.getInput('model') || core.getInput('gemini-model');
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
    const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
      owner,
      repo,
      pull_number: prNumber,
      per_page: 100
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

      core.info(`Auditing Pine Script: ${file.filename} using ${apiProvider}...`);

      // Fetch file content
      const { data: fileContentData } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: file.filename,
        ref: context.payload.pull_request.head.sha
      });

      const content = Buffer.from(fileContentData.content, 'base64').toString('utf-8');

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

File to audit: ${file.filename}

Code:
\`\`\`pinescript
${content}
\`\`\`
`;

      if (customPrompt) {
        prompt += `\n\nAdditional Custom Guidelines:\n${customPrompt}`;
      }

      try {
        const auditReport = await callLlm(prompt, apiProvider, apiKey, model);

        const commentBody = `### 📊 AI Pine Script Auditor Report for \`${file.filename}\`
        
${auditReport}

*Audited automatically by [AI Pine Script Auditor](https://github.com/AKzar1el/ai-pinescript-auditor) using ${apiProvider} AI.*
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
        core.setFailed(`Failed to audit ${file.filename}: ${err.message}`);
      }
    }

  } catch (error) {
    core.setFailed(error.message);
  }
}

run();
