#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const CONFIG_NAME = '.verification-setup.json'

const HELP = [
  '기준 판 실패 확인: 새로 쓰거나 고친 시험이 고치기 전 코드에서 실패하는지 본다.',
  '',
  '사용: node base-fail.mjs [--repo <폴더>] [--base origin/main] [--json]',
  '',
  '  --repo <폴더>   검사할 git 저장소 (기본: 현재 폴더)',
  '  --base <ref>    기준 ref (기본: origin/main). 기준 = merge-base <ref> HEAD',
  '  --json          {"base", "files": [{"path","result","reason"}]} 로 낸다',
  '',
  '하는 일',
  '  1. 기준에서 지금 작업 트리까지 바뀐 시험 파일(더한 것·고친 것·추적 안 된 새 것)을 모은다.',
  '     이름만 바꾼 것(R100)과 지운 것은 뺀다. 시험 파일은 프로젝트 파일의 tests 글롭으로 가른다.',
  '  2. 기준 커밋을 임시 worktree 로 꺼내(baseSetup 이 있으면 한 번 돌린다) 파일마다 지금 내용을',
  '     덮어쓰고 runTests 로 그 파일 하나만 돌린다. 끝 0 이 아니어야 좋음.',
  '  3. 지금 판에서도 같은 파일을 돌려 통과하는지 본다.',
  '  4. 좋음으로 세기 전에 대조를 돌린다. 기준에 이미 있던 파일은 기준 내용 그대로 돌려 통과해야 하고,',
  '     새 파일은 기준과 지금이 같은 시험 파일 하나(같은 패키지 폴더 우선)를 기준 판에서 돌려 통과해야 한다.',
  '     대조가 실패하거나 대조할 시험이 없으면 판단 못 함이다(준비가 안 된 기준 판의 실패를 좋음으로 세지 않는다).',
  '     같은 대조 파일은 한 번만 돌린다.',
  '  5. 임시 worktree 는 늘 지운다.',
  '',
  '면제: 기준..HEAD 커밋 메시지의 "Base-Pass: <경로|all> <까닭>" 줄.',
  '  이미 맞던 동작에 시험을 처음 붙일 때 쓴다. 까닭이 없는 줄은 무시한다. 면제한 파일은 돌리지 않는다.',
  '',
  '프로젝트 파일 ' + CONFIG_NAME + ' (저장소 루트)의 칸',
  '  runTests       필수. 시험 파일만 돌리는 명령 틀. {files} 는 따옴표로 감싼 저장소 루트 기준 경로',
  '  tests          필수. 시험 파일 글롭 배열',
  '  baseSetup      선택. 기준 판에서 한 번 돌릴 준비 명령',
  '  baseTimeoutSec 선택. 명령 하나의 시간 한도 초 (기본 300)',
  '',
  'JSON result 값: fail-at-base(좋음, control 에 대조 파일) · pass-at-base · fail-now · exempt · setup-failed · timeout · cannot-judge(판단 못 함)',
  '끝 코드: 0 문제 없음 · 1 기준에서도 통과·지금 판에서 실패·시간 초과가 있음 · 2 준비 실패·판단 못 함·설정 없음·인자 오류',
].join('\n')

const LABELS = {
  'fail-at-base': '좋음 (기준에서 실패)',
  'pass-at-base': '기준에서도 통과',
  'fail-now': '지금 판에서 실패',
  exempt: '면제',
  'setup-failed': '준비 실패',
  timeout: '시간 초과',
  'cannot-judge': '판단 못 함',
}

function fail(message, code = 2) {
  process.stderr.write(message + '\n')
  process.exit(code)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), base: 'origin/main', json: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      if (i + 1 >= argv.length) fail(arg + ' 값이 없다. --help 참고')
      return argv[++i]
    }
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(HELP + '\n')
      process.exit(0)
    } else if (arg === '--repo') opts.repo = resolve(value())
    else if (arg === '--base') opts.base = value()
    else if (arg === '--json') opts.json = true
    else fail('알 수 없는 인자 ' + arg + '. --help 참고')
  }
  return opts
}

function git(cwd, args, { allowFail = false } = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.status !== 0) {
    if (allowFail) return null
    const line = (result.stderr || '').split('\n').find((l) => l.trim()) || 'git ' + args[0] + ' 실패'
    throw new Error(line.trim())
  }
  return result.stdout
}

function globToRegex(glob) {
  let out = ''
  let depth = 0
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?'
          i += 2
        } else {
          out += '.*'
          i += 1
        }
      } else out += '[^/]*'
    } else if (c === '?') out += '[^/]'
    else if (c === '{') {
      out += '(?:'
      depth++
    } else if (c === '}' && depth > 0) {
      out += ')'
      depth--
    } else if (c === ',' && depth > 0) out += '|'
    else out += c.replace(/[.+^$()|[\]\\{}]/g, '\\$&')
  }
  return new RegExp('^' + out + '$')
}

function matchesAny(globs, path) {
  return globs.some((g) => globToRegex(g).test(path))
}

function shellQuote(text) {
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

function failLine(text, code) {
  const lines = (text || '').split('\n').map((l) => l.trim()).filter(Boolean)
  const hit = lines.find((l) => /✖|not ok|FAIL|AssertionError|Error/.test(l))
  return hit || '끝 코드 ' + code
}

function commonDirs(a, b) {
  const x = a.split('/').slice(0, -1)
  const y = b.split('/').slice(0, -1)
  let n = 0
  while (n < x.length && n < y.length && x[n] === y[n]) n++
  return n
}

function lastLine(text) {
  const lines = (text || '').split('\n').map((l) => l.trim()).filter(Boolean)
  return lines.length ? lines[lines.length - 1] : ''
}

function loadConfig(root) {
  const file = join(root, CONFIG_NAME)
  if (!existsSync(file)) fail('프로젝트 파일 없음')
  let config
  try {
    config = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    fail(CONFIG_NAME + ' 를 읽지 못했다 (' + error.message + ')')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail(CONFIG_NAME + ' 가 JSON 객체가 아니다')
  return config
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v !== '') : []
}

function changedTests(root, mergeBase, testGlobs) {
  const parts = git(root, ['diff', '--name-status', '-z', '-M', mergeBase]).split('\0')
  const found = new Set()
  for (let i = 0; i < parts.length; i++) {
    const status = parts[i]
    if (status === '') continue
    if (status[0] === 'R' || status[0] === 'C') {
      const to = parts[i + 2]
      i += 2
      if (status === 'R100') continue
      found.add(to)
    } else {
      const name = parts[++i]
      if (status[0] === 'D') continue
      found.add(name)
    }
  }
  for (const name of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
    if (name !== '') found.add(name)
  }
  return [...found].filter((p) => matchesAny(testGlobs, p) && existsSync(join(root, p))).sort()
}

function exemptions(root, mergeBase) {
  const text = git(root, ['log', '--format=%B%x00', mergeBase + '..HEAD'], { allowFail: true }) || ''
  const list = []
  for (const line of text.split('\n')) {
    const m = /^Base-Pass:\s*(\S+)(?:\s+(.*\S))?\s*$/.exec(line.replace(/\0/g, ''))
    if (!m) continue
    if (!m[2]) {
      process.stderr.write('Base-Pass 줄에 까닭이 없어 무시한다: ' + line.trim() + '\n')
      continue
    }
    list.push({ target: m[1], reason: m[2] })
  }
  return list
}

function exemptionFor(list, path) {
  const hit = list.find((e) => e.target === 'all' || e.target === path || matchesAny([e.target], path))
  return hit ? hit.reason : null
}

let activeChild = null

function run(command, cwd, timeoutMs) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  return new Promise((resolvePromise) => {
    const child = spawn('sh', ['-c', command], { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    activeChild = child
    let output = ''
    let timedOut = false
    const collect = (chunk) => {
      output += chunk
      if (output.length > 200000) output = output.slice(-100000)
    }
    child.stdout.setEncoding('utf8').on('data', collect)
    child.stderr.setEncoding('utf8').on('data', collect)
    const timer = setTimeout(() => {
      timedOut = true
      killGroup(child)
    }, timeoutMs)
    const finish = (code) => {
      clearTimeout(timer)
      if (activeChild === child) activeChild = null
      resolvePromise({ code, timedOut, output })
    }
    child.on('error', (error) => {
      output += error.message
      finish(127)
    })
    child.on('close', (code) => finish(code === null ? 1 : code))
  })
}

function killGroup(child) {
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    try {
      child.kill('SIGKILL')
    } catch {}
  }
}

function commandFor(template, path) {
  const quoted = shellQuote(path)
  return template.includes('{files}') ? template.split('{files}').join(quoted) : template + ' ' + quoted
}

let cleanup = () => {}

function onSignal(signal) {
  if (activeChild) killGroup(activeChild)
  cleanup()
  process.exit(signal === 'SIGINT' ? 130 : 143)
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  let root
  try {
    root = git(opts.repo, ['rev-parse', '--show-toplevel']).trim()
  } catch (error) {
    fail('git 저장소가 아니다: ' + error.message)
  }
  const config = loadConfig(root)
  const runTests = typeof config.runTests === 'string' ? config.runTests.trim() : ''
  if (runTests === '') fail('runTests 칸 없음')
  const testGlobs = stringList(config.tests)
  if (testGlobs.length === 0) fail('tests 칸 없음')
  const baseSetup = typeof config.baseSetup === 'string' ? config.baseSetup.trim() : ''
  const timeoutSec = Number.isFinite(config.baseTimeoutSec) && config.baseTimeoutSec > 0 ? config.baseTimeoutSec : 300
  const timeoutMs = timeoutSec * 1000

  let mergeBase
  try {
    mergeBase = git(root, ['merge-base', opts.base, 'HEAD']).trim()
  } catch (error) {
    fail('기준을 찾지 못했다 (' + opts.base + '): ' + error.message)
  }

  const targets = changedTests(root, mergeBase, testGlobs)
  const results = []
  let setupFailed = false

  if (targets.length > 0) {
    const exempt = exemptions(root, mergeBase)
    const toRun = []
    for (const path of targets) {
      const reason = exemptionFor(exempt, path)
      if (reason !== null) results.push({ path, result: 'exempt', reason })
      else toRun.push(path)
    }

    if (toRun.length > 0) {
      const tmp = mkdtempSync(join(tmpdir(), 'base-fail-'))
      const wt = join(tmp, 'base')
      let added = false
      cleanup = () => {
        if (added) {
          spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root, stdio: 'ignore' })
          spawnSync('git', ['worktree', 'prune'], { cwd: root, stdio: 'ignore' })
          added = false
        }
        rmSync(tmp, { recursive: true, force: true })
      }
      process.on('SIGINT', () => onSignal('SIGINT'))
      process.on('SIGTERM', () => onSignal('SIGTERM'))
      try {
        git(root, ['worktree', 'add', '--detach', wt, mergeBase])
        added = true

        let keep = []
        if (baseSetup !== '') {
          const setup = await run(baseSetup, wt, timeoutMs)
          if (setup.code !== 0) {
            setupFailed = true
            const why = setup.timedOut ? 'baseSetup 시간 초과' : 'baseSetup 실패: ' + lastLine(setup.output)
            for (const path of toRun) results.push({ path, result: 'setup-failed', reason: why })
          } else {
            const status = git(wt, ['status', '--porcelain', '--untracked-files=normal', '-z'])
            keep = status
              .split('\0')
              .filter((e) => e.startsWith('?? '))
              .map((e) => e.slice(3).replace(/\/$/, ''))
          }
        }

        const restore = () => {
          const cleanArgs = ['clean', '-fdq']
          for (const name of keep) cleanArgs.push('-e', '/' + name)
          git(wt, ['checkout', '--', '.'])
          git(wt, cleanArgs)
        }
        const targetSet = new Set(targets)
        const inBase = (p) => git(root, ['cat-file', '-e', mergeBase + ':' + p], { allowFail: true }) !== null
        let baseTests = null
        const unchangedControl = (path) => {
          if (baseTests === null) {
            const listed = git(root, ['ls-tree', '-r', '--name-only', '-z', mergeBase]).split('\0').filter(Boolean)
            baseTests = listed.filter((p) => matchesAny(testGlobs, p) && !targetSet.has(p) && existsSync(join(root, p)))
          }
          const ranked = baseTests
            .map((p) => ({ p, n: commonDirs(p, path) }))
            .sort((a, b) => b.n - a.n || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0))
          for (const { p } of ranked) {
            const same = git(root, ['show', mergeBase + ':' + p], { allowFail: true }) === readFileSync(join(root, p), 'utf8')
            if (same) return p
          }
          return null
        }
        const controlRuns = new Map()
        const controlFor = async (path) => {
          const control = inBase(path) ? path : unchangedControl(path)
          if (control === null) return { ok: false, path: null, reason: '대조할 시험 없음 — 판단 못 함' }
          if (!controlRuns.has(control)) {
            const ran = await run(commandFor(runTests, control), wt, timeoutMs)
            restore()
            const why = ran.timedOut ? timeoutSec + '초 안에 끝나지 않았다' : failLine(ran.output, ran.code)
            controlRuns.set(control, ran.code === 0 && !ran.timedOut ? { ok: true } : { ok: false, reason: '기준 판을 돌리지 못함: ' + why + (control === path ? '' : ' (대조 ' + control + ')') })
          }
          return { ...controlRuns.get(control), path: control }
        }

        if (!setupFailed) {
          for (const path of toRun) {
            const dest = join(wt, path)
            mkdirSync(dirname(dest), { recursive: true })
            copyFileSync(join(root, path), dest)
            const base = await run(commandFor(runTests, path), wt, timeoutMs)
            restore()

            const now = await run(commandFor(runTests, path), root, timeoutMs)
            if (now.timedOut) {
              results.push({ path, result: 'timeout', reason: '지금 판에서 ' + timeoutSec + '초 안에 끝나지 않았다' })
            } else if (now.code !== 0) {
              results.push({ path, result: 'fail-now', reason: '지금 판에서 실패: ' + failLine(now.output, now.code) })
            } else if (base.timedOut) {
              results.push({ path, result: 'timeout', reason: '기준 판에서 ' + timeoutSec + '초 안에 끝나지 않았다' })
            } else if (base.code === 0) {
              results.push({ path, result: 'pass-at-base', reason: '기준에서도 통과 — 이 시험은 이번 변경을 지키지 않는다' })
            } else {
              const control = await controlFor(path)
              if (control.ok) {
                results.push({ path, result: 'fail-at-base', reason: '기준에서 실패: ' + failLine(base.output, base.code), control: control.path })
              } else {
                results.push({ path, result: 'cannot-judge', reason: control.reason })
              }
            }
          }
        }
      } finally {
        cleanup()
      }
    }
  }

  results.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  if (opts.json) {
    process.stdout.write(JSON.stringify({ base: mergeBase, files: results }, null, 2) + '\n')
  } else if (results.length === 0) {
    process.stdout.write('바뀐 시험 없음\n')
  } else {
    for (const r of results) process.stdout.write('[' + LABELS[r.result] + '] ' + r.path + ' — ' + r.reason + '\n')
    const count = (k) => results.filter((r) => r.result === k).length
    process.stdout.write(
      '합계 ' + results.length + ': 좋음 ' + count('fail-at-base') + ' · 기준에서도 통과 ' + count('pass-at-base') +
        ' · 지금 판에서 실패 ' + count('fail-now') + ' · 면제 ' + count('exempt') + ' · 시간 초과 ' + count('timeout') +
        ' · 준비 실패 ' + count('setup-failed') + ' · 판단 못 함 ' + count('cannot-judge') + '\n',
    )
  }

  if (setupFailed || results.some((r) => r.result === 'cannot-judge')) return 2
  return results.some((r) => r.result === 'pass-at-base' || r.result === 'fail-now' || r.result === 'timeout') ? 1 : 0
}

main().then(
  (code) => process.exit(code),
  (error) => {
    cleanup()
    process.stderr.write('base-fail: ' + (error && error.message ? error.message : error) + '\n')
    process.exit(2)
  },
)
