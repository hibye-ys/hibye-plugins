#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const USAGE = [
  '사용: node verify.mjs [--repo <폴더>]',
  '프로젝트 파일(.verification-setup.json)의 verify 명령을 저장소 루트에서 셸로 돌린다.',
  '끝 코드 0 이고 돌리는 동안 작업 트리가 바뀌지 않았으면 <git-dir>/verification-setup/verified.json 에 {"tree","at"} 를 적는다.',
  'Stop 훅이 이 파일로 "이 트리는 검증됐다" 를 안다. 끝 코드는 verify 의 끝 코드, 프로젝트 파일·verify 칸이 없으면 2.',
  '예: node scripts/verify.mjs',
].join('\n')

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd() }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      process.exit(0)
    } else if (arg === '--repo') {
      if (i + 1 >= argv.length) fail('--repo 값이 없다. ' + USAGE)
      opts.repo = resolve(argv[++i])
    } else fail('알 수 없는 인자 ' + arg + '\n' + USAGE)
  }
  return opts
}

function git(root, args, env) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: env || process.env, maxBuffer: 256 * 1024 * 1024 })
  if (result.error || result.status !== 0) {
    const line = ((result.stderr || '').split('\n').find((l) => l.trim()) || 'git ' + args[0] + ' 실패').trim()
    throw new Error(line)
  }
  return result.stdout
}

function workTree(root) {
  const tmp = mkdtempSync(join(tmpdir(), 'vs-index-'))
  try {
    const index = join(tmp, 'index')
    const real = resolve(root, git(root, ['rev-parse', '--git-path', 'index']).trim())
    if (existsSync(real)) {
      copyFileSync(real, index)
      const stat = statSync(real)
      utimesSync(index, stat.atime, stat.mtime)
    }
    const env = { ...process.env, GIT_INDEX_FILE: index }
    git(root, ['add', '-A'], env)
    return git(root, ['write-tree'], env).trim()
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  let root
  try {
    root = git(opts.repo, ['rev-parse', '--show-toplevel']).trim()
  } catch (error) {
    fail('git 저장소가 아니다: ' + error.message)
  }
  const file = join(root, '.verification-setup.json')
  if (!existsSync(file)) fail('프로젝트 파일 없음')
  let config
  try {
    config = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    fail('.verification-setup.json 을 읽지 못했다: ' + error.message)
  }
  const verify = config && typeof config.verify === 'string' ? config.verify.trim() : ''
  if (verify === '') fail('프로젝트 파일에 verify 칸이 없다')
  const gitDir = git(root, ['rev-parse', '--absolute-git-dir']).trim()
  const before = workTree(root)
  const run = spawnSync(verify, { cwd: root, shell: true, stdio: 'inherit' })
  const code = typeof run.status === 'number' ? run.status : 1
  if (code !== 0) return code
  const after = workTree(root)
  if (after !== before) {
    process.stderr.write('검증 중에 파일이 바뀌었다 — 다시 돌린다\n')
    return 1
  }
  const dir = join(gitDir, 'verification-setup')
  mkdirSync(dir, { recursive: true })
  const target = join(dir, 'verified.json')
  const tmp = target + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify({ tree: after, at: Date.now() }) + '\n')
  renameSync(tmp, target)
  return 0
}

process.exitCode = main()
