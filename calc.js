// Pure deterministic LLM Token Counter & API Cost Calculator (2026 Models · 100% Client-Side)

export const MODEL_PRICING = [
  {
    id: 'claude-sonnet-4',
    name: 'Claude Sonnet 4 / 4.5',
    provider: 'Anthropic',
    contextWindow: 200000,
    inputPer1M: 3.0,
    cachedInputPer1M: 0.3,
    outputPer1M: 15.0,
    tag: 'Coding Default'
  },
  {
    id: 'claude-opus-4',
    name: 'Claude Opus 4 / 4.5',
    provider: 'Anthropic',
    contextWindow: 200000,
    inputPer1M: 15.0,
    cachedInputPer1M: 1.5,
    outputPer1M: 75.0,
    tag: 'Flagship'
  },
  {
    id: 'claude-haiku-4',
    name: 'Claude Haiku 4.5',
    provider: 'Anthropic',
    contextWindow: 200000,
    inputPer1M: 0.8,
    cachedInputPer1M: 0.08,
    outputPer1M: 4.0,
    tag: 'Fast & Cheap'
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1 / GPT-4o',
    provider: 'OpenAI',
    contextWindow: 1000000,
    inputPer1M: 2.0,
    cachedInputPer1M: 0.5,
    outputPer1M: 8.0,
    tag: '1M Context'
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'OpenAI',
    contextWindow: 1000000,
    inputPer1M: 0.4,
    cachedInputPer1M: 0.1,
    outputPer1M: 1.6,
    tag: 'Budget'
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google',
    contextWindow: 1000000,
    inputPer1M: 1.25,
    cachedInputPer1M: 0.31,
    outputPer1M: 10.0,
    tag: 'Long Context'
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google',
    contextWindow: 1000000,
    inputPer1M: 0.15,
    cachedInputPer1M: 0.0375,
    outputPer1M: 0.6,
    tag: 'Ultra Fast'
  },
  {
    id: 'deepseek-v3',
    name: 'DeepSeek V3 / Chat',
    provider: 'DeepSeek',
    contextWindow: 128000,
    inputPer1M: 0.27,
    cachedInputPer1M: 0.07,
    outputPer1M: 1.1,
    tag: 'Open Weights'
  }
];

export function clampNonNeg(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Deterministic client-side token estimator calibrated for English prose,
 * source code (punctuation/indentation heavy), and CJK ideographs.
 */
export function estimateTokens(text = '') {
  const str = String(text || '');
  if (!str) {
    return { chars: 0, words: 0, lines: 0, cjkChars: 0, codeSymbols: 0, tokens: 0 };
  }
  const chars = str.length;
  const lines = str.split(/\r?\n/).length;
  const words = str.trim() ? str.trim().split(/\s+/).length : 0;

  // CJK characters average ~1.5 tokens per character in BPE tokenizers
  const cjkMatches = str.match(/[\u3000-\u303F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;

  // Code symbols ({}[]()=;:<>./\) split more aggressively into standalone tokens
  const symMatches = str.match(/[{}[\]()=;:<>./\\+\-*&|!@#$%^~`,"']/g);
  const codeSymbols = symMatches ? symMatches.length : 0;

  const nonCjkChars = Math.max(chars - cjkChars, 0);
  const baseAsciiTokens = nonCjkChars / 4.0;
  const codePenalty = codeSymbols * 0.18;
  const cjkTokens = cjkChars * 1.45;

  const tokens = Math.max(1, Math.round(baseAsciiTokens + codePenalty + cjkTokens));
  return { chars, words, lines, cjkChars, codeSymbols, tokens };
}

export function calculateRequestCost(model, {
  inputTokens = 1000,
  outputTokens = 500,
  cacheHitPct = 0
} = {}) {
  const inTok = clampNonNeg(inputTokens);
  const outTok = clampNonNeg(outputTokens);
  const cacheRatio = Math.min(Math.max(clampNonNeg(cacheHitPct), 0), 100) / 100;

  const cachedTokens = inTok * cacheRatio;
  const uncachedTokens = inTok - cachedTokens;

  const uncachedCost = (uncachedTokens / 1_000_000) * model.inputPer1M;
  const cachedCost = (cachedTokens / 1_000_000) * model.cachedInputPer1M;
  const outputCost = (outTok / 1_000_000) * model.outputPer1M;
  const totalCost = uncachedCost + cachedCost + outputCost;

  const noCacheCost = (inTok / 1_000_000) * model.inputPer1M + outputCost;
  const cacheSavings = Math.max(noCacheCost - totalCost, 0);
  const contextUsagePct = model.contextWindow > 0 ? Math.min(((inTok + outTok) / model.contextWindow) * 100, 100) : 0;

  return {
    modelId: model.id,
    modelName: model.name,
    provider: model.provider,
    tag: model.tag,
    contextWindow: model.contextWindow,
    singleCallCost: round6(totalCost),
    cacheSavingsPerCall: round6(cacheSavings),
    contextUsagePct: round2(contextUsagePct)
  };
}

export function calculateMonthlyComparison({
  inputTokens = 4000,
  outputTokens = 1000,
  dailyRequests = 100,
  cacheHitPct = 60,
  daysPerMonth = 30
} = {}, models = MODEL_PRICING) {
  const reqs = clampNonNeg(dailyRequests);
  const days = Math.max(clampNonNeg(daysPerMonth), 1);

  return models.map((model) => {
    const call = calculateRequestCost(model, { inputTokens, outputTokens, cacheHitPct });
    const dailyCost = call.singleCallCost * reqs;
    const monthlyCost = dailyCost * days;
    const annualCost = monthlyCost * 12;
    const monthlyCacheSavings = call.cacheSavingsPerCall * reqs * days;

    return {
      ...call,
      dailyCost: round2(dailyCost),
      monthlyCost: round2(monthlyCost),
      annualCost: round2(annualCost),
      monthlyCacheSavings: round2(monthlyCacheSavings)
    };
  });
}

export function buildMarkdownCostTable(rows, { inputTokens, outputTokens, dailyRequests, cacheHitPct } = {}) {
  const header = [
    `### LLM API Cost Comparison (${Number(inputTokens).toLocaleString()} in / ${Number(outputTokens).toLocaleString()} out · ${Number(dailyRequests).toLocaleString()} req/day · ${cacheHitPct}% cache hit)`,
    '',
    '| Model | Provider | Per Call | Monthly (30d) | Annual | Cache Savings/mo |',
    '| :--- | :--- | ---: | ---: | ---: | ---: |'
  ];
  const lines = rows.map((r) =>
    `| ${r.modelName} | ${r.provider} | $${r.singleCallCost.toFixed(4)} | $${r.monthlyCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | $${r.annualCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | $${r.monthlyCacheSavings.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} |`
  );
  return [...header, ...lines].join('\n');
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round6(n) {
  return Math.round((n + Number.EPSILON) * 1_000_000) / 1_000_000;
}
