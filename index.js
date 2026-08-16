// dsh-plugin-safe-install: serves the bundled `dsh-plugin-safe-install` skill
// (safe DSH plugin installation workflow) through the ctx.skills provider API.
//
// The plugin itself is intentionally tiny and dependency-free: it scans the
// package's own `skills/` directory (bundle layout: <name>/SKILL.md) and
// registers a provider so the skill appears in the agent's skill catalog as
// soon as the plugin is installed. No lifecycle scripts, no network access.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-plugin-safe-install'
export const inject = ['skills']

const SKILLS_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'skills')
const SKILL_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Split leading YAML frontmatter (--- ... ---) off a SKILL.md file. */
function splitFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (!m) return null
  return { data: m[1], body: text.slice(m[0].length) }
}

/** Line-oriented YAML subset: `key: value` (scalar values only). */
function frontmatterField(data, key) {
  const re = new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm')
  const m = re.exec(data)
  if (!m) return undefined
  const value = m[1].trim().replace(/^["']|["']$/g, '')
  return value === '' ? undefined : value
}

function parseBoolScalar(value) {
  if (value === undefined || value === '') return undefined
  return /^(true|yes|on|1)$/i.test(value)
}

/** Parse a SKILL.md into the fields the provider API consumes, or null. */
function extractSkillFields(text) {
  const fm = splitFrontmatter(text)
  if (fm === null) return null
  const name = frontmatterField(fm.data, 'name')
  const description = frontmatterField(fm.data, 'description')
  if (name === undefined || description === undefined || !SKILL_NAME_RE.test(name)) return null
  const whenToUse = frontmatterField(fm.data, 'whenToUse')
  const disable = parseBoolScalar(frontmatterField(fm.data, 'disable-model-invocation') ?? '')
  const userInvocable = parseBoolScalar(frontmatterField(fm.data, 'user-invocable') ?? '')
  return {
    name,
    description,
    ...(whenToUse !== undefined && whenToUse !== '' ? { whenToUse } : {}),
    invocation: {
      modelInvocable: disable !== true,
      userInvocable: userInvocable !== false,
    },
    body: fm.body.trim(),
  }
}

/** Scan one SKILL.md file into a provider candidate (bundle layout). */
async function scanSkillFile(file, dir, signal) {
  signal?.throwIfAborted()
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return null
  }
  const fields = extractSkillFields(text)
  if (fields === null) return null
  return {
    name: fields.name,
    description: fields.description,
    ...(fields.whenToUse !== undefined ? { whenToUse: fields.whenToUse } : {}),
    invocation: fields.invocation,
    source: 'bundle',
    provider: 'dsh-plugin-safe-install',
    rank: 1000,
    resourceBase: { kind: 'directory', path: dir },
    path: file,
    locator: { file, dir },
  }
}

/** Scan a skills root for `<name>/SKILL.md` bundles and `<name>.md` files. */
async function scanSkillDir(dir, signal) {
  signal?.throwIfAborted()
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const candidates = []
  for (const entry of entries) {
    signal?.throwIfAborted()
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      const skill = await scanSkillFile(join(abs, 'SKILL.md'), dir, signal)
      if (skill !== null) candidates.push(skill)
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      const skill = await scanSkillFile(abs, dir, signal)
      if (skill !== null) candidates.push(skill)
    }
  }
  return candidates
}

export function apply(ctx) {
  ctx.skills.registerProvider((control) => ({
    name: 'dsh-plugin-safe-install',
    async list(options) {
      return scanSkillDir(SKILLS_ROOT, options?.signal)
    },
    async get(candidate, options) {
      options?.signal?.throwIfAborted()
      let text
      try {
        text = await readFile(candidate.locator.file, 'utf8')
      } catch {
        return undefined
      }
      const fields = extractSkillFields(text)
      if (fields === null) return undefined
      return {
        name: fields.name,
        description: fields.description,
        ...(fields.whenToUse !== undefined ? { whenToUse: fields.whenToUse } : {}),
        invocation: fields.invocation,
        source: 'bundle',
        provider: 'dsh-plugin-safe-install',
        resourceBase: { kind: 'directory', path: candidate.locator.dir },
        path: candidate.locator.file,
        content: fields.body,
      }
    },
  }))
}

// Exported for tests.
export { extractSkillFields }
