/**
 * One place for model choices, so swapping a model or provider is a one-line change.
 * Mastra's model router reads ANTHROPIC_API_KEY from the environment for anthropic/* models.
 */
export const MODELS = {
  /** Agents that write or judge code need the strongest code reasoning. */
  code: 'anthropic/claude-sonnet-5-5',
  /** Agents that write specs and docs can use a cheaper, faster model. */
  writing: 'anthropic/claude-haiku-5-5',
} as const;

export const AGENT_MODELS = {
  product: MODELS.writing,
  testing: MODELS.code,
  coder: MODELS.code,
} as const;
