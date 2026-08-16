import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { extractSkillFields, scanSkillDir } from '../index.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKILL_FILE = join(ROOT, 'skills', 'dsh-plugin-safe-install', 'SKILL.md')

test('bundled SKILL.md parses with valid frontmatter', async () => {
  const text = await readFile(SKILL_FILE, 'utf8')
  const fields = extractSkillFields(text)
  assert.ok(fields, 'SKILL.md frontmatter must parse')
  assert.equal(fields.name, 'dsh-plugin-safe-install')
  assert.ok(fields.description.length > 0, 'description must be present')
  assert.ok(/[\u4e00-\u9fff]/.test(fields.description), 'description should include Chinese')
  assert.ok(/[A-Za-z]/.test(fields.description), 'description should include English')
  assert.equal(fields.invocation.modelInvocable, true)
  assert.equal(fields.invocation.userInvocable, true)
  assert.ok(fields.body.length > 500, 'skill body must be substantial')
  assert.ok(fields.body.includes('五级验证'), 'body must include Chinese content')
  assert.ok(fields.body.includes('Five-Level'), 'body must include English content')
})

test('frontmatter parser rejects invalid skills', () => {
  assert.equal(extractSkillFields('no frontmatter here'), null)
  assert.equal(extractSkillFields('---\nname: no-description\n---\nbody'), null)
  assert.equal(extractSkillFields('---\nname: Bad Name!\ndescription: x\n---\nbody'), null)
})

test('frontmatter parser handles quoted scalars and bool flags', () => {
  const fields = extractSkillFields(
    '---\nname: my-skill\ndescription: "a quoted description"\ndisable-model-invocation: true\n---\nbody',
  )
  assert.ok(fields)
  assert.equal(fields.name, 'my-skill')
  assert.equal(fields.description, 'a quoted description')
  assert.equal(fields.invocation.modelInvocable, false)
})

test('scanSkillDir finds bundle and flat layouts, skips invalid ones', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'skill-scan-'))
  try {
    // bundle layout: <name>/SKILL.md
    await mkdir(join(dir, 'alpha'))
    await writeFile(
      join(dir, 'alpha', 'SKILL.md'),
      '---\nname: alpha\ndescription: "alpha skill"\n---\nbody alpha',
      'utf8',
    )
    // flat layout: <name>.md
    await writeFile(join(dir, 'beta.md'), '---\nname: beta\ndescription: "beta skill"\n---\nbody beta', 'utf8')
    // invalid: no frontmatter -> skipped
    await writeFile(join(dir, 'garbage.md'), 'no frontmatter here', 'utf8')
    // invalid: missing description -> skipped
    await mkdir(join(dir, 'broken'))
    await writeFile(join(dir, 'broken', 'SKILL.md'), '---\nname: broken\n---\nbody', 'utf8')

    const found = await scanSkillDir(dir)
    assert.deepEqual(found.map((c) => c.name).sort(), ['alpha', 'beta'])
    assert.ok(found.every((c) => c.provider === 'dsh-plugin-safe-install'))
    assert.ok(found.every((c) => c.source === 'bundle'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('scanSkillDir tolerates missing directories', async () => {
  const found = await scanSkillDir(join(tmpdir(), 'does-not-exist-' + Date.now()))
  assert.deepEqual(found, [])
})
