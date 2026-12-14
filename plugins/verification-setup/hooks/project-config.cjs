'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const CONFIG_NAME = '.verification-setup.json'

function readInput() {
  try {
    const raw = process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8')
    const input = JSON.parse(raw)
    return input && typeof input === 'object' ? input : null
  } catch {
    return null
  }
}

function repoRoot(cwd) {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' })
  if (result.error || result.status !== 0) return null
  const root = result.stdout.trim()
  return root === '' ? null : root
}

function loadProject(cwd) {
  const dir = typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd()
  const root = repoRoot(dir)
  if (root === null) return null
  const file = path.join(root, CONFIG_NAME)
  if (!fs.existsSync(file)) return null
  try {
    const config = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('JSON 객체가 아니다')
    return { root, config }
  } catch (error) {
    process.stderr.write(`verification-setup: ${CONFIG_NAME} 를 읽지 못해 이 훅은 건너뛴다 (${error.message})\n`)
    return null
  }
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item !== '') : []
}

module.exports = { readInput, loadProject, stringList }
