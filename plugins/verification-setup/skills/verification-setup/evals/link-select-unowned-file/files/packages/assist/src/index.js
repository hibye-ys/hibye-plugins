import { readFileSync } from 'node:fs'

// 모델에게 줄 글은 저장소 뿌리의 prompts/<일>.md 에 둔다.
const promptFile = (task) => new URL(`../../../prompts/${task}.md`, import.meta.url)

export const loadPrompt = (task) => readFileSync(promptFile(task), 'utf8')

export function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`프롬프트 칸 ${key} 를 채울 값이 없다`)
    return vars[key]
  })
}

// TAGDESK_MODEL=fake 면 글을 보지 않고 늘 같은 답을 주는 가짜 모델이다(연결 테스트가 쓴다).
export function modelFromEnv(env = process.env) {
  if (env.TAGDESK_MODEL === 'fake') return { complete: () => '(요약)' }
  throw new Error('TAGDESK_MODEL 이 없다 — 실모델은 운영에서만 붙인다')
}

export function summarize(note, model) {
  return model.complete(fill(loadPrompt('summarize'), { title: note.title, tags: note.tags.join(', ') }))
}
