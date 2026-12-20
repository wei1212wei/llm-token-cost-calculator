import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODEL_PRICING,
  estimateTokens,
  calculateRequestCost,
  calculateMonthlyComparison,
  buildMarkdownCostTable
} from './calc.js';

test('estimateTokens handles empty input, English prose, source code, and CJK accurately', () => {
  assert.equal(estimateTokens('').tokens, 0);

  const en = estimateTokens('Keep your AGENTS.md under 35 lines so Claude Code does not waste context tokens on every turn.');
  assert.ok(en.tokens >= 18 && en.tokens <= 30, `unexpected EN tokens: ${en.tokens}`);
  assert.equal(en.cjkChars, 0);

  const code = estimateTokens('export function sum(a, b) { return [a, b].reduce((x, y) => x + y, 0); }');
  assert.ok(code.codeSymbols >= 10);
  assert.ok(code.tokens > en.tokens * 0.7);

  const zh = estimateTokens('台灣自由接案者與獨立開發者零後端工具箱');
  assert.equal(zh.cjkChars, 19);
  assert.ok(zh.tokens >= 25 && zh.tokens <= 32, `unexpected CJK tokens: ${zh.tokens}`);
});

test('calculateRequestCost accurately computes uncached and cached costs + savings', () => {
  const sonnet = MODEL_PRICING.find((m) => m.id === 'claude-sonnet-4');
  const noCache = calculateRequestCost(sonnet, { inputTokens: 100000, outputTokens: 10000, cacheHitPct: 0 });
  // 0.1M * $3 + 0.01M * $15 = $0.30 + $0.15 = $0.45
  assert.equal(noCache.singleCallCost, 0.45);
  assert.equal(noCache.cacheSavingsPerCall, 0);

  const cached80 = calculateRequestCost(sonnet, { inputTokens: 100000, outputTokens: 10000, cacheHitPct: 80 });
  // uncached: 0.02M * $3 = $0.06; cached: 0.08M * $0.30 = $0.024; output: $0.15 -> $0.234
  assert.equal(cached80.singleCallCost, 0.234);
  assert.equal(cached80.cacheSavingsPerCall, 0.216);
});

test('calculateMonthlyComparison scales across all 8 models and generates clean Markdown table', () => {
  const rows = calculateMonthlyComparison({
    inputTokens: 10000,
    outputTokens: 2000,
    dailyRequests: 100,
    cacheHitPct: 50,
    daysPerMonth: 30
  });
  assert.equal(rows.length, MODEL_PRICING.length);
  const flash = rows.find((r) => r.modelId === 'gemini-2.5-flash');
  const opus = rows.find((r) => r.modelId === 'claude-opus-4');
  assert.ok(flash.monthlyCost < opus.monthlyCost);

  const md = buildMarkdownCostTable(rows, { inputTokens: 10000, outputTokens: 2000, dailyRequests: 100, cacheHitPct: 50 });
  assert.ok(md.includes('| Claude Sonnet 4 / 4.5 |'));
  assert.ok(md.includes('| Gemini 2.5 Flash |'));
  assert.ok(md.includes('50% cache hit'));
});
