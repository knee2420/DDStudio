import type { SkillDefinition } from '../contract/profile';

/** SKILL.md(YAML frontmatter + 본문)를 파싱해 SkillDefinition으로 변환한다 */
export function parseSkillMarkdown(id: string, markdown: string): SkillDefinition {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { id, name: id, description: '', instructions: markdown.trim() };
  }
  const [, frontmatter = '', body = ''] = match;
  const meta: Record<string, string> = {};
  for (const line of frontmatter.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  const triggers = meta['triggers'] ? meta['triggers'].split(',').map((t) => t.trim()).filter(Boolean) : undefined;
  const recommendedTools = meta['tools'] ? meta['tools'].split(',').map((t) => t.trim()).filter(Boolean) : undefined;
  return {
    id,
    name: meta['name'] || id,
    description: meta['description'] || '',
    instructions: body.trim(),
    triggers,
    recommendedTools,
    version: meta['version'],
  };
}

/** SKILL.md + 참고 문서를 ReAct/시스템 프롬프트 조각으로 직렬화한다 (`agent-core/react/skill.py` 대응). */
export function formatSkillAsPrompt(
  skill: SkillDefinition,
  options?: { readonly maxChars?: number; readonly references?: Readonly<Record<string, string>> },
): string {
  const maxChars = options?.maxChars ?? 14_000;
  const parts: string[] = [`# SKILL: ${skill.name}`];
  if (skill.description) parts.push(skill.description);
  parts.push('', skill.instructions.trim());
  if (options?.references) {
    for (const [refName, refText] of Object.entries(options.references)) {
      parts.push('', `## 참고 문서: ${refName}`, refText.trim());
    }
  }
  const text = parts.join('\n');
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…(스킬 본문 일부 생략)`;
}

export function createSkillRegistry(initial: readonly SkillDefinition[] = []) {
  const skills = new Map<string, SkillDefinition>();
  for (const skill of initial) skills.set(skill.id, skill);

  return {
    register(skill: SkillDefinition): void {
      skills.set(skill.id, skill);
    },
    registerMarkdown(id: string, markdown: string): SkillDefinition {
      const skill = parseSkillMarkdown(id, markdown);
      skills.set(skill.id, skill);
      return skill;
    },
    get(id: string): SkillDefinition | undefined {
      return skills.get(id);
    },
    list(): SkillDefinition[] {
      return [...skills.values()];
    },
    /** 명시적으로 바인딩된 스킬 + 프롬프트 키워드로 트리거된 스킬을 온디맨드 로드한다 */
    resolve(skillIds: readonly string[], prompt?: string): SkillDefinition[] {
      const selected = new Map<string, SkillDefinition>();
      for (const id of skillIds) {
        const found = skills.get(id);
        if (found) selected.set(found.id, found);
      }
      if (prompt) {
        const lower = prompt.toLowerCase();
        for (const skill of skills.values()) {
          if (skill.triggers?.some((trigger) => lower.includes(trigger.toLowerCase()))) {
            selected.set(skill.id, skill);
          }
        }
      }
      return [...selected.values()];
    },
  };
}
export type SkillRegistry = ReturnType<typeof createSkillRegistry>;
