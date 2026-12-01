// Unit tests for shared/model-family: canonical family classification across engines, wrapper prefixes,
// null/empty model defaults, cross-engine same-family matching, unknown fallbacks, and display labels.
import { describe, expect, it } from 'vitest';
import { familyLabel, modelFamily, reviewFamilyBlocked, sameModelFamily, strictModelFamily } from '../../../src/shared/model-family';

describe('modelFamily', () => {
  it('classifies anthropic models across engines and tokens', () => {
    expect(modelFamily('claude', 'claude-sonnet-4-6')).toBe('anthropic');
    expect(modelFamily('claude', 'opus')).toBe('anthropic');
    expect(modelFamily('claude', 'haiku')).toBe('anthropic');
    expect(modelFamily('claude', 'fable-1')).toBe('anthropic');
    expect(modelFamily('claude', 'mythos-preview')).toBe('anthropic');
    expect(modelFamily('antigravity', 'claude-opus-4-6')).toBe('anthropic');
    expect(modelFamily('cursor', 'anthropic/claude-3.5-sonnet')).toBe('anthropic');
  });

  it('classifies openai models including reasoning and oss tokens', () => {
    expect(modelFamily('codex', 'gpt-5.4')).toBe('openai');
    expect(modelFamily('codex', 'gpt-5.3-codex')).toBe('openai');
    expect(modelFamily('antigravity', 'gpt-oss-120b')).toBe('openai');
    expect(modelFamily('cursor', 'o1-preview')).toBe('openai');
    expect(modelFamily('cursor', 'o3-mini')).toBe('openai');
    expect(modelFamily('cursor', 'o4-mini')).toBe('openai');
    expect(modelFamily('opencode', 'openai/gpt-4o')).toBe('openai');
  });

  it('classifies google, xai, cursor and other known model families', () => {
    expect(modelFamily('antigravity', 'gemini-2.5-pro')).toBe('google');
    expect(modelFamily('cursor', 'google/gemini-3-flash')).toBe('google');
    expect(modelFamily('cursor', 'xai/grok-3')).toBe('xai');
    expect(modelFamily('cursor', 'grok-2')).toBe('xai');
    expect(modelFamily('cursor', 'composer-1')).toBe('cursor');
    expect(modelFamily('opencode', 'deepseek-r1')).toBe('deepseek');
    expect(modelFamily('opencode', 'qwen-2.5-coder')).toBe('qwen');
    expect(modelFamily('opencode', 'kimi-k2')).toBe('moonshot');
    expect(modelFamily('opencode', 'moonshot-v1')).toBe('moonshot');
    expect(modelFamily('opencode', 'minimax-m1')).toBe('minimax');
    expect(modelFamily('opencode', 'mistral-large')).toBe('mistral');
    expect(modelFamily('opencode', 'codestral-latest')).toBe('mistral');
    expect(modelFamily('opencode', 'devstral-small')).toBe('mistral');
    expect(modelFamily('opencode', 'llama-3.3-70b')).toBe('meta');
    expect(modelFamily('opencode', 'glm-4.5')).toBe('zhipu');
    expect(modelFamily('opencode', 'zhipu-chat')).toBe('zhipu');
  });

  it('unwraps wrapper prefixes before checking inner families or provider prefix', () => {
    expect(modelFamily('opencode', 'openrouter/anthropic/claude-3.5-sonnet')).toBe('anthropic');
    expect(modelFamily('opencode', 'opencode/kimi-k2')).toBe('moonshot');
    expect(modelFamily('opencode', 'azure/gpt-4o')).toBe('openai');
    expect(modelFamily('opencode', 'bedrock/us.anthropic.claude-3-5-sonnet-20241022-v2:0')).toBe('anthropic');
    expect(modelFamily('opencode', 'vertex/gemini-2.5-pro')).toBe('google');
    expect(modelFamily('opencode', 'openrouter/cohere/command-a')).toBe('cohere');
    expect(modelFamily('opencode', 'openrouter/big-pickle')).toBeNull();
    expect(modelFamily('opencode', 'cohere/command-r')).toBe('cohere');
  });

  it('uses single-family engine defaults when model is null or empty', () => {
    expect(modelFamily('claude', null)).toBe('anthropic');
    expect(modelFamily('claude', '')).toBe('anthropic');
    expect(modelFamily('claude', '   ')).toBe('anthropic');
    expect(modelFamily('codex', null)).toBe('openai');
    expect(modelFamily('antigravity', undefined)).toBe('google');
    expect(modelFamily('cursor', null)).toBeNull();
    expect(modelFamily('opencode', '')).toBeNull();
  });

  it('does not false-match partial substrings inside unrelated tokens', () => {
    expect(modelFamily('opencode', 'decomposition-v1')).toBeNull();
    expect(modelFamily('opencode', 'cross-encoder')).toBeNull();
  });
});

describe('sameModelFamily', () => {
  it('matches same family across different engines', () => {
    expect(sameModelFamily({ engine: 'claude', model: 'claude-sonnet-4-6' }, { engine: 'antigravity', model: 'claude-opus-4-6' })).toBe(true);
    expect(sameModelFamily({ engine: 'codex', model: null }, { engine: 'antigravity', model: 'gpt-oss-120b' })).toBe(true);
    expect(sameModelFamily({ engine: 'claude', model: null }, { engine: 'codex', model: null })).toBe(false);
    expect(sameModelFamily({ engine: 'antigravity', model: 'gemini-2.5-pro' }, { engine: 'claude', model: 'sonnet' })).toBe(false);
  });

  it('falls back to engine and model equality when either family is unknown', () => {
    expect(sameModelFamily({ engine: 'opencode', model: 'big-pickle' }, { engine: 'opencode', model: 'Big-Pickle' })).toBe(true);
    expect(sameModelFamily({ engine: 'opencode', model: null }, { engine: 'opencode', model: 'big-pickle' })).toBe(true);
    expect(sameModelFamily({ engine: 'opencode', model: 'big-pickle' }, { engine: 'opencode', model: 'other-model' })).toBe(false);
    expect(sameModelFamily({ engine: 'opencode', model: 'big-pickle' }, { engine: 'cursor', model: 'big-pickle' })).toBe(false);
    expect(sameModelFamily({ engine: 'claude', model: null }, { engine: 'opencode', model: 'big-pickle' })).toBe(false);
  });
});

describe('familyLabel', () => {
  it('returns human-readable labels for known families and fallbacks for others', () => {
    expect(familyLabel('anthropic')).toBe('Claude');
    expect(familyLabel('openai')).toBe('OpenAI');
    expect(familyLabel('google')).toBe('Gemini');
    expect(familyLabel('xai')).toBe('Grok');
    expect(familyLabel('cursor')).toBe('Cursor');
    expect(familyLabel('deepseek')).toBe('DeepSeek');
    expect(familyLabel('qwen')).toBe('Qwen');
    expect(familyLabel('moonshot')).toBe('Kimi');
    expect(familyLabel('mistral')).toBe('Mistral');
    expect(familyLabel('meta')).toBe('Llama');
    expect(familyLabel('zhipu')).toBe('Zhipu');
    expect(familyLabel('cohere')).toBe('Cohere');
    expect(familyLabel(null, 'opencode')).toBe('opencode');
    expect(familyLabel(undefined)).toBe('sconosciuta');
  });
});

describe('strictModelFamily and reviewFamilyBlocked', () => {
  it('accepts only known provider prefixes, tokens, and strictly single-family engines (claude, codex)', () => {
    expect(strictModelFamily('claude', null)).toBe('anthropic');
    expect(strictModelFamily('codex', '')).toBe('openai');
    expect(strictModelFamily('antigravity', null)).toBeNull();
    expect(strictModelFamily('antigravity', 'gemini-2.5-pro')).toBe('google');
    expect(strictModelFamily('opencode', 'openrouter/anthropic/claude-3.5-sonnet')).toBe('anthropic');
    expect(strictModelFamily('opencode', 'gateway/custom-model')).toBeNull();
    expect(strictModelFamily('opencode', 'openrouter/cohere/command-a')).toBeNull();
    // display modelFamily keeps loose prefix fallback
    expect(modelFamily('opencode', 'gateway/custom-model')).toBe('gateway');
  });

  it('blocks review whenever either author or reviewer has an unknown strict family or both match', () => {
    const claude = { engine: 'claude' as const, model: 'claude-sonnet-4-6' };
    const codex = { engine: 'codex' as const, model: 'gpt-5.4' };
    const gateway = { engine: 'opencode' as const, model: 'gateway/custom-model' };
    expect(reviewFamilyBlocked(codex, claude)).toBe(false);
    expect(reviewFamilyBlocked(claude, claude)).toBe(true);
    expect(reviewFamilyBlocked(gateway, claude)).toBe(true);
    expect(reviewFamilyBlocked(codex, gateway)).toBe(true);
    expect(reviewFamilyBlocked({ engine: 'antigravity', model: null }, claude)).toBe(true);
  });
});
