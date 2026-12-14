'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { readInput, loadProject } = require('./project-config.cjs')
const { workTree, gitDirOf, safeId, writeState, STATE_DIR } = require('./stop-unverified.cjs')

function main() {
  const input = readInput()
  if (!input) return 0
  const project = loadProject(input.cwd)
  if (project === null) return 0
  if (typeof project.config.verify !== 'string' || project.config.verify.trim() === '') return 0
  try {
    const file = path.join(gitDirOf(project.root), STATE_DIR, 'session-' + safeId(input.session_id) + '.json')
    if (fs.existsSync(file)) return 0
    writeState(file, { tree: workTree(project.root), at: Date.now() })
  } catch (error) {
    process.stderr.write('verification-setup: 세션 시작 트리를 적지 못했다 (' + error.message + ')\n')
  }
  return 0
}

process.exitCode = main()
