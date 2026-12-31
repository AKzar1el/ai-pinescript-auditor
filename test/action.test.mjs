import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

// Run the actual bundled GitHub Action against fixture HTTP endpoints. The
// preload intercepts all outbound fetches, so no external service is contacted.
async function fixture(t, { files = [{ filename: 'strategies/Test.pine', status: 'modified' }], provider = 'gemini', llmStatus = 200, noPr = false, paginated = false, exclude = '' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pine-fixture-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    calls.push({ method: req.method, url: req.url, body });
    res.setHeader('content-type', 'application/json');
    const send = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    if (req.url.startsWith('/repos/fixture/project/pulls/7/files')) {
      if (paginated && !req.url.includes('page=2')) {
        res.setHeader('link', `<http://127.0.0.1:${server.address().port}/repos/fixture/project/pulls/7/files?per_page=100&page=2>; rel="next"`);
        return send(200, [{ filename: 'README.md', status: 'modified' }]);
      }
      return send(200, files);
    }
    if (req.url === '/repos/fixture/project/contents/strategies%2FTest.pine?ref=abc123') return send(200, { type: 'file', encoding: 'base64', content: Buffer.from('//@version=6\nindicator("Test")').toString('base64') });
    if (req.url === '/llm') return send(llmStatus, { candidates: [{ content: { parts: [{ text: 'Fixture audit report' }] } }], content: [{ text: 'Fixture audit report' }], choices: [{ message: { content: 'Fixture audit report' } }], error: 'SENSITIVE_PROVIDER_BODY' });
    if (req.url === '/repos/fixture/project/issues/7/comments') return send(201, { id: 1 });
    send(404, { message: 'Unexpected fixture request' });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  await writeFile(join(dir, 'event.json'), JSON.stringify(noPr ? {} : { pull_request: { number: 7, head: { sha: 'abc123' } } }));
  await writeFile(join(dir, 'preload.mjs'), `const originalFetch = globalThis.fetch; globalThis.fetch = (input, options) => { const url = new URL(typeof input === 'string' ? input : input.url ?? input); if (url.origin === '${base}') return originalFetch(input, options); if (['generativelanguage.googleapis.com', 'api.openai.com', 'api.anthropic.com', 'api.deepseek.com', 'api.groq.com', 'openrouter.ai'].includes(url.hostname)) return originalFetch('${base}/llm', { ...options, headers: { ...options.headers, 'x-fixture-provider': url.hostname } }); throw new Error('Unexpected non-fixture request: ' + url.hostname); };`);
  const env = { PATH: process.env.PATH, GITHUB_API_URL: base, GITHUB_REPOSITORY: 'fixture/project', GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: join(dir, 'event.json'), 'INPUT_GITHUB-TOKEN': 'fixture-token', 'INPUT_API-KEY': 'fixture-key', 'INPUT_API-PROVIDER': provider, 'INPUT_EXCLUDE-PATHS': exclude, INPUT_MODEL: 'fixture-model' };
  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', join(dir, 'preload.mjs'), 'dist/index.js'], { env });
    let output = ''; child.stdout.on('data', x => output += x); child.stderr.on('data', x => output += x);
    const timeout = setTimeout(() => child.kill(), 10000);
    child.on('error', reject); child.on('close', code => { clearTimeout(timeout); resolve({ code, output, calls }); });
  });
  return result;
}

test('audits a changed Pine file at the PR head and posts its report', async t => {
  const r = await fixture(t);
  assert.equal(r.code, 0, r.output + JSON.stringify(r.calls));
  assert.ok(r.calls.some(c => c.url === '/repos/fixture/project/contents/strategies%2FTest.pine?ref=abc123'), r.output);
  const comment = r.calls.find(c => c.url.endsWith('/comments'));
  assert.match(JSON.parse(comment.body).body, /Fixture audit report/);
});
test('provider errors fail the action and do not echo raw response bodies', async t => {
  const r = await fixture(t, { llmStatus: 429 });
  assert.equal(r.code, 1, r.output);
  assert.match(r.output, /429/);
  assert.doesNotMatch(r.output, /SENSITIVE_PROVIDER_BODY/);
  assert.ok(!r.calls.some(c => c.url.endsWith('/comments')));
});
test('unknown providers fail before making any request', async t => {
  const r = await fixture(t, { provider: 'unrecognized' });
  assert.equal(r.code, 1, r.output);
  assert.match(r.output, /Unsupported API provider/i);
  assert.equal(r.calls.length, 0);
});
test('skips removed or unrelated files', async t => {
  const r = await fixture(t, { files: [{ filename: 'deleted.pine', status: 'removed' }, { filename: 'README.md', status: 'modified' }] });
  assert.equal(r.code, 0, r.output + JSON.stringify(r.calls));
  assert.equal(r.calls.length, 1);
});

test('fetches subsequent PR file pages', async t => {
  const r = await fixture(t, { paginated: true });
  assert.equal(r.code, 0, r.output);
  assert.ok(r.calls.some(c => c.url.includes('page=2')));
  assert.ok(r.calls.some(c => c.url.endsWith('/comments')));
});
test('respects excluded paths', async t => {
  const r = await fixture(t, { exclude: 'strategies/*' });
  assert.equal(r.code, 0, r.output);
  assert.equal(r.calls.length, 1);
});
for (const provider of ['openai', 'anthropic', 'deepseek', 'groq', 'openrouter']) {
  test(`routes ${provider} requests and posts a report`, async t => {
    const r = await fixture(t, { provider });
    assert.equal(r.code, 0, r.output);
    assert.ok(r.calls.some(c => c.url === '/llm'));
    assert.match(JSON.parse(r.calls.find(c => c.url.endsWith('/comments')).body).body, /Fixture audit report/);
  });
}
