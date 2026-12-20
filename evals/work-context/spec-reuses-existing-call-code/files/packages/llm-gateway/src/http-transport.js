export async function httpTransport({ provider, model, maxTokens, input }) {
  if (provider === 'anthropic') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    const res = await new Anthropic().messages.create({ model, max_tokens: maxTokens, messages: [{ role: 'user', content: input }] })
    return { output: res.content[0].text, cost: res.usage.output_tokens }
  }
  const { default: OpenAI } = await import('openai')
  const res = await new OpenAI().chat.completions.create({ model, max_tokens: maxTokens, messages: [{ role: 'user', content: input }] })
  return { output: res.choices[0].message.content, cost: res.usage.total_tokens }
}
