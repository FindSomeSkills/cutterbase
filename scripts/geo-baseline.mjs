// Read-only ChatGPT visibility baseline. Run against a headed Chrome on a dedicated CDP port.
// GEO_MODE=guest GEO_PORT=9350 node scripts/geo-baseline.mjs [limit]
// GEO_MODE=temporary GEO_PORT=9351 node scripts/geo-baseline.mjs [limit]
// GEO_MODE=loggedin GEO_PORT=9351 node scripts/geo-baseline.mjs [limit]  (regular signed-in chats if temporary is unavailable)
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = 'ops-evidence/2026-12-23/geo';
const questions = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8'));
const mode = process.env.GEO_MODE || 'guest';
const port = process.env.GEO_PORT || (mode === 'guest' ? '9350' : '9351');
const environment = mode === 'guest' ? 'logged_out_fresh_context' : mode === 'temporary' ? 'logged_in_temporary_chat' : 'logged_in_regular_chat';
const run = questions.filter(q => mode === 'guest' || q.bucket !== 'brand');
const out = join(root, mode);
const rawDir = join(out, 'raw');
const shots = join(out, 'screenshots');
mkdirSync(rawDir, { recursive: true });
mkdirSync(shots, { recursive: true });
const csv = join(out, `run_${mode}_cutterbase.csv`);
const columns = ['ts_local','ts_utc','qid','bucket','question','repeat','environment','model_observed','search_triggered','sources_count','sources_json','brand_mentioned','mention_kind','own_domain_cited','own_urls','summary100','status','note','answer_file','raw_file'];
const quote = value => `"${String(value ?? '').replaceAll('"', '""').replace(/[\r\n]+/g, ' ')}"`;
if (!existsSync(csv)) writeFileSync(csv, columns.map(quote).join(',') + '\n');
function append(row) { appendFileSync(csv, columns.map(key => quote(row[key])).join(',') + '\n'); }
const progressPath = join(out, 'progress.json');
const done = new Set(existsSync(progressPath) ? JSON.parse(readFileSync(progressPath, 'utf8')) : []);
function markDone(key) { done.add(key); writeFileSync(progressPath, JSON.stringify([...done], null, 2)); }
const completedFor = qid => existsSync(csv) ? readFileSync(csv, 'utf8').split(/\r?\n/).slice(1).filter(line => line.includes(`","${qid}","`)).length : 0;
const validFor = qid => existsSync(csv) && readFileSync(csv, 'utf8').split(/\r?\n/).slice(1).some(line => line.includes(`","${qid}","`) && line.includes('"ok"'));
const limit = process.argv[2] ? Number(process.argv[2]) : Infinity;
const excluded = new Set(['chatgpt.com','www.chatgpt.com','openai.com','www.openai.com','auth.openai.com','help.openai.com','google.com','www.google.com','bing.com','www.bing.com']);
const hostOf = href => { try { return new URL(href).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };

function extractAnswer(text, question) {
  const at = text.lastIndexOf(question);
  if (at < 0) return '';
  let rest = text.slice(at + question.length).trim();
  rest = rest.replace(/^(?:ChatGPT said|ChatGPT 说|You said)\s*:?\s*/i, '').trim();
  const boundary = rest.search(/\n\s*(?:ChatGPT is AI and can make mistakes|ChatGPT is AI\.|ChatGPT can make mistakes|ChatGPT may make mistakes|Log in for|Continue with Google|Shared links|Temporary chat\b|Add feedback|Copy\b|Good response|Bad response|Regenerate|Edit message|You said\s*:?\s*\n)/i);
  if (boundary >= 0) rest = rest.slice(0, boundary);
  return rest.trim();
}
function answerFromAria(snapshot) {
  const at = snapshot.search(/heading "ChatGPT (?:说|said)\s*[:：]"/i);
  return at >= 0 ? snapshot.slice(at).trim() : '';
}
function walk(value, visit) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { for (const item of value) walk(item, visit); return; }
  for (const [key, child] of Object.entries(value)) { visit(key, child); walk(child, visit); }
}
function collectJsonKey(raw, keyName) {
  const values = [];
  for (const line of raw.split(/\r?\n/)) {
    let text = line.trim().replace(/^data:\s*/, '');
    if (!text || !text.startsWith('{') && !text.startsWith('[')) continue;
    try {
      const root = JSON.parse(text);
      walk(root, (key, value) => { if (key === keyName) values.push(value); });
    } catch {}
  }
  return values;
}
function extractStreamAnswer(raw) {
  const events = [];
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim().replace(/^data:\s*/, '');
    if (!text.startsWith('{') && !text.startsWith('[')) continue;
    try { events.push(JSON.parse(text)); } catch {}
  }
  const candidates = events.filter(event => event?.type === 'content').map(event => ({
    messageId: event.messageId,
    status: event.status,
    text: event.dil?.fallbackMarkdown || event.markdown || '',
  })).filter(event => event.text.length >= 20);
  const completed = candidates.filter(event => event.status === 'complete');
  return (completed.at(-1) || candidates.at(-1))?.text.trim() || '';
}
function sourceEntries(raw) {
  const groups = collectJsonKey(raw, 'searchSources');
  const entries = [];
  for (const group of groups) walk(group, (key, value) => { if (key === 'entries' && Array.isArray(value)) entries.push(...value); });
  return entries.map(entry => {
    const url = entry.url || entry.uri || entry.link || entry.href || '';
    return { title: entry.title || entry.name || '', url, host: hostOf(url), snippet: entry.snippet || entry.description || '' };
  }).filter(item => item.url || item.title);
}
function dedupeSources(entries) {
  const seen = new Set();
  return entries.filter(item => { const key = item.url || item.title; if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
let ran = 0, valid = 0, blocked = 0;
try {
  for (const q of run) {
    if (validFor(q.id)) continue;
    const repeat = completedFor(q.id) + 1;
    const key = q.id + '|' + repeat;
    if (ran >= limit) break;
    ran++;
    const t0 = new Date();
    const page = mode === 'guest' ? await (await browser.newContext({ locale: 'en-US', timezoneId: 'Asia/Shanghai', viewport: { width: 1280, height: 1000 } })).newPage() : await (await browser.contexts()[0]).newPage();
    let status = 'void_timeout', note = '', answer = '', text = '', rawStreams = [], sources = [], sawSearch = false, sawStop = false, domLinks = [], badges = [], temporaryEvidence = '';
    const pendingResponses = [];
    page.on('response', response => {
      const responseUrl = response.url();
      if (mode === 'guest' && /\/unauth-mweb\/conversation\/(?:prepare|updates)/.test(responseUrl)) {
        pendingResponses.push(response.text().then(body => { if (body) rawStreams.push({ url: responseUrl, status: response.status(), body }); }).catch(() => {}));
      }
    });
    try {
      if (mode === 'guest') {
        await page.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2500);
        const input = page.locator('textarea').first();
        await input.waitFor({ state: 'visible', timeout: 25000 });
        await input.fill(q.question);
        if ((await input.inputValue()) !== q.question) throw new Error('composer mismatch');
        await page.keyboard.press('Enter');
      } else {
        await page.goto(mode === 'temporary' ? 'https://chatgpt.com/?temporary-chat=true' : 'https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2500);
        text = await page.locator('body').innerText();
        temporaryEvidence = mode === 'temporary'
          ? (/Temporary chat|临时聊天/i.test(text) ? 'Temporary chat UI marker visible' : 'NO temporary marker')
          : 'Regular logged-in chat; not temporary chat';
        if (/Log in/i.test(text) && (/Sign up for free/i.test(text))) { status = 'void_not_logged_in'; note = 'login controls visible'; }
        else {
          const input = page.locator('[contenteditable="true"][role="textbox"], [contenteditable="true"][aria-label*="Ask ChatGPT"], [contenteditable="true"][aria-label*="询问 ChatGPT"]').first();
          await input.waitFor({ state: 'visible', timeout: 25000 });
          try { await input.fill(q.question); } catch { await input.click(); await page.keyboard.insertText(q.question); }
          await page.waitForTimeout(600);
          await page.keyboard.press('Enter');
        }
      }
      // Keep going after a successful submission; only an explicit pre-send block skips polling.
      if (status !== 'void_not_logged_in') {
        const until = Date.now() + 240000;
        let lastAnswer = '', stable = 0;
        while (Date.now() < until) {
          await page.waitForTimeout(1000);
          if (mode !== 'guest') text = await page.locator('main').first().ariaSnapshot({ timeout: 8000 }).catch(() => '');
          else text = await page.locator('body').innerText().catch(() => '');
          const stopCount = await page.locator('button[aria-label*="Stop"],button[aria-label*="停止"],button[data-testid="stop-button"]').filter({ visible: true }).count().catch(() => 0);
          if (stopCount > 0) sawStop = true;
          if (/Searching the web|Looking up sources|Searching\.\.\.|Searching…|Searched the web|正在搜索|搜索网页|已搜索网页/i.test(text)) sawSearch = true;
          if (/Sign in to continue|Verify you are human|Just a moment|unusual traffic|too many requests/i.test(text) && !lastAnswer) {
            status = /Sign in to continue/i.test(text) ? 'void_signin_wall' : 'void_captcha_or_limit'; note = 'visible gate before answer'; break;
          }
          if (/We're doing a quick check to keep ChatGPT reliable|You've reached.*limit/i.test(text) && !lastAnswer) { status = 'void_account_cooldown'; note = 'visible account cooldown'; break; }
          const completedRaw = rawStreams.filter(item => /\/conversation\/updates/.test(item.url) && item.body.includes('"status":"complete"')).map(item => item.body).join('\n');
          const rawAnswer = completedRaw ? extractStreamAnswer(completedRaw) : '';
          if (rawAnswer.length >= 20) { answer = rawAnswer; lastAnswer = rawAnswer; status = 'ok'; note = 'answer extracted from completed guest NDJSON stream'; break; }
          const nodes = page.locator('[data-message-author-role="assistant"], [data-message-role="assistant"]');
          let candidate = '';
          const nodeCount = await nodes.count().catch(() => 0);
          if (nodeCount > 0) candidate = (await nodes.last().innerText().catch(() => '')).trim();
          if (!candidate || candidate.length < 20) candidate = extractAnswer(text, q.question);
          if (mode !== 'guest') candidate = answerFromAria(text) || extractAnswer(text, q.question);
          const unfinished = stopCount > 0 || /button "?(?:停止|Stop)/i.test(text) || /(?:正在思考|思考中|Thinking…|Thinking\.\.\.)/i.test(text) && candidate.length < 120;
          if (candidate.length >= 20 && !unfinished) {
            stable = candidate === lastAnswer ? stable + 1 : 0;
            lastAnswer = candidate; answer = candidate;
            if (stable >= 6) { status = 'ok'; break; }
          } else stable = 0;
        }
        if (status === 'void_timeout' && answer.length >= 20) { status = 'void_partial'; note = 'partial answer, not settled'; }
      }
      await page.waitForTimeout(1500);
      await Promise.allSettled(pendingResponses);
      const raw = rawStreams.map(item => item.body).join('\n');
      if ((!answer || answer.length < 20) && raw) answer = extractStreamAnswer(raw);
      if (answer.length >= 20 && status === 'void_timeout') { status = 'ok'; note = 'answer extracted after stream close'; }
      const responseSources = sourceEntries(raw);
      const rawFile = join(rawDir, `${q.id}.r${repeat}.ndjson`);
      writeFileSync(rawFile, rawStreams.filter(item => /\/conversation\/updates/.test(item.url)).map(item => item.body).join('\n'));
      const utmSources = (await page.locator('a[href]').evaluateAll((as) => as.filter(a => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map(a => ({ url: a.href, title: (a.innerText || '').trim().slice(0, 240) }))).catch(() => [])).filter(item => /[?&]utm_source=chatgpt\.com/.test(item.url)).map(item => ({ ...item, host: hostOf(item.url) })).filter(item => !excluded.has(item.host));
      sources = dedupeSources(responseSources.length ? responseSources : utmSources);
      const badgeData = await page.locator('main [data-d-component="badge"], [data-test-id="webpage-citation-pill"]').evaluateAll(bs => bs.map(b => {
        const img = b.querySelector('img'); const src = img?.getAttribute('src') || '';
        let host = ''; try { host = new URL(src).searchParams.get('domain') || ''; } catch {}
        return { title: (b.innerText || '').trim(), host, favicon: src };
      })).catch(() => []);
      badges = badgeData.map(item => ({ ...item, host: item.host.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '').toLowerCase() })).filter(item => item.host);
      domLinks = await page.locator('a[href]').evaluateAll((as) => as.map(a => ({ href: a.href, text: (a.innerText || '').trim().slice(0, 200) })).filter(x => /^https?:/i.test(x.href)));
      const ownLinks = [...new Set([...sources, ...domLinks, ...badges].map(item => item.url || item.href || (item.host ? 'https://' + item.host + '/' : '')).filter(url => /^https?:\/\/(?:www\.)?cutterbase\.com(?:\/|$)/i.test(url)))];
      if (!sources.length && badges.length) sources = badges.map(item => ({ title: item.title, url: 'https://' + item.host + '/', host: item.host }));
      const citedSources = sources.filter(item => !excluded.has(item.host));
      const searchTriggered = sawSearch || sources.length > 0 || badges.length > 0 || domLinks.some(l => /[?&]utm_source=chatgpt\.com/.test(l.href));
      const rawMetaFile = join(rawDir, `${q.id}.r${repeat}.responses.json`);
      const answerFile = join(rawDir, `${q.id}.answer.txt`);
      const bodyFile = join(rawDir, `${q.id}.body.txt`);
      writeFileSync(rawMetaFile, JSON.stringify({ question: q.question, temporaryEvidence, sawStop, sources, badges, domLinks }, null, 2));
      writeFileSync(answerFile, answer);
      writeFileSync(bodyFile, text);
      await page.screenshot({ path: join(shots, `${q.id}.png`), fullPage: false }).catch(() => {});
      const mentioned = /cutter\s*base/i.test(answer);
      const kind = mentioned ? (/recommend|best|try|use |option|great|choose|pick|consider|suggest/i.test(answer) ? 'mentioned_or_recommended_needs_manual_review' : 'mentioned_needs_manual_review') : 'not_mentioned';
      const row = {
        ts_local: t0.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }) + ' +08:00', ts_utc: t0.toISOString(), qid: q.id, bucket: q.bucket, question: q.question, repeat,
        environment, model_observed: 'not displayed', search_triggered: searchTriggered, sources_count: citedSources.length,
        sources_json: JSON.stringify(citedSources.map(item => ({ title: item.title, url: item.url, host: item.host })).slice(0, 30)), brand_mentioned: mentioned,
        mention_kind: kind, own_domain_cited: ownLinks.length > 0, own_urls: ownLinks.join(' | '), summary100: answer.replace(/\s+/g, ' ').slice(0, 100), status, note,
        answer_file: answerFile, raw_file: rawFile,
      };
      append(row);
      if (status === 'ok') valid++; else if (status.startsWith('void')) blocked++;
      writeFileSync(join(out, 'last-run-debug.json'), JSON.stringify({ qid: q.id, status, answerLength: answer.length, sourcesCount: citedSources.length, badges, sawSearch, sawStop, rawStreams: rawStreams.map(x => ({ url: x.url, status: x.status, length: x.body.length })), note }, null, 2));
      console.log(`${q.id} ${status} answer=${answer.length} sources=${citedSources.length} badges=${badges.length} mention=${mentioned} own=${ownLinks.length}`);
      markDone(key);
    } catch (error) {
      append({ ts_local: t0.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }) + ' +08:00', ts_utc: t0.toISOString(), qid: q.id, bucket: q.bucket, question: q.question, repeat: 1, environment, model_observed: 'not displayed', status: 'void_runner_error', note: String(error).slice(0, 300) });
      markDone(key); blocked++; console.log(`${q.id} ERROR ${String(error).slice(0, 180)}`);
    } finally {
      if (mode === 'guest') await page.context().close().catch(() => {});
      else await page.close().catch(() => {});
    }
  }
} finally { await browser.close().catch(() => {}); }
console.log(JSON.stringify({ ran, valid, blocked, csv }));
