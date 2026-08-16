import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractSkillFields } from '../index.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKILL_FILE = join(ROOT, 'skills', 'dsh-plugin-safe-install', 'SKILL.md')

test('bundled SKILL.md parses with valid frontmatter', async () => {
  const text = await readFile(SKILL_FILE, 'utf8')
  const fields = extractSkillFields(text)
  assert.ok(fields, 'SKILL.md frontmatter must parse')
  assert.equal(fields.name, 'dsh-plugin-safe-install')
  assert.ok(fields.description.length > 0, 'description must be present')
  assert.equal(fields.invocation.modelInvocable, true)
  assert.equal(fields.invocation.userInvocable, true)
  assert.ok(fields.body.length > 500, 'skill body must be substantial')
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
