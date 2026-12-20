import OpenAI from 'openai'
export const generate = (prompt) => new OpenAI().images.generate({ prompt })
