export default [
  {
    files: ['packages/**/*.js'],
    ignores: ['packages/llm-gateway/**'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: ['openai', '@anthropic-ai/sdk', '@google/genai'],
        patterns: ['@shop/llm-gateway/src/*', '**/llm-gateway/src/*'],
      }],
    },
  },
]
