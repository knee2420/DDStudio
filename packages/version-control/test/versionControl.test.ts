import { describe, expect, it } from 'vitest';
import {
  createVersionControl,
  type OutlineDoc,
  type WorkspaceFile,
} from '../src/index';

describe('version-control core & adapters', () => {
  it('creates checkpoints, detects added/modified/deleted/renamed/moved, and computes folder rollups', () => {
    const vc = createVersionControl();
    const v1: WorkspaceFile[] = [
      { path: 'docs/a.md', content: 'alpha' },
      { path: 'docs/old-name.md', content: 'same-rename-body' },
      { path: 'docs/move-me.md', content: 'same-move-body' },
      { path: 'docs/remove.md', content: 'gone' },
    ];
    const v2: WorkspaceFile[] = [
      { path: 'docs/a.md', content: 'alpha updated' },
      { path: 'docs/new-name.md', content: 'same-rename-body' },
      { path: 'archive/move-me.md', content: 'same-move-body' },
      { path: 'docs/new.md', content: 'brand new' },
    ];

    const cp1 = vc.checkpoints.createCheckpoint(v1, { label: 'init', authorType: 'human' });
    const cp2 = vc.checkpoints.createCheckpoint(v2, {
      label: 'agent edit',
      authorType: 'agent',
      agentRunId: 'run-1',
      reason: '정리 및 갱신',
    });

    const diff = vc.checkpoints.diffCheckpoints(cp1.id, cp2.id);
    const byPath = new Map(diff.entries.map((e) => [e.path, e]));

    expect(byPath.get('docs/a.md')?.kind).toBe('modified');
    expect(byPath.get('docs/new-name.md')?.kind).toBe('renamed');
    expect(byPath.get('docs/new-name.md')?.oldPath).toBe('docs/old-name.md');
    expect(byPath.get('archive/move-me.md')?.kind).toBe('moved');
    expect(byPath.get('archive/move-me.md')?.oldPath).toBe('docs/move-me.md');
    expect(byPath.get('docs/new.md')?.kind).toBe('added');
    expect(byPath.get('docs/remove.md')?.kind).toBe('deleted');

    expect(diff.stats).toEqual({ added: 1, modified: 1, deleted: 1, renamed: 1, moved: 1 });
    expect(diff.folders.find((f) => f.folder === 'docs')?.total).toBe(4);
    expect(cp2.annotations.some((a) => a.target === 'docs/a.md' && a.authorType === 'agent')).toBe(true);

    // Restore Dry-run conflict detection
    const dirtyCurrent: WorkspaceFile[] = [
      ...v2.filter((f) => f.path !== 'docs/a.md'),
      { path: 'docs/a.md', content: 'dirty unsaved edit' },
      { path: 'docs/untracked.md', content: 'new unsaved file' },
    ];
    const plan = vc.checkpoints.planRestore(cp1.id, dirtyCurrent);
    expect(plan.conflicts.map((c) => c.path).sort()).toEqual(['docs/a.md', 'docs/untracked.md']);
  });

  it('computes line diff, inline word diff, and unified patch', () => {
    const vc = createVersionControl();
    const res = vc.diffText('문서 저장 방식은 간단합니다.\n두 번째 줄', '문서 저장 방식은 매우 안전합니다.\n두 번째 줄');
    expect(res.stats.addedLines).toBeGreaterThanOrEqual(1);
    expect(res.stats.removedLines).toBeGreaterThanOrEqual(1);
    expect(res.inlineWords.some((s) => s.kind === 'added' && s.value.includes('안전'))).toBe(true);

    const patch = vc.createPatch('doc.md', 'a\nb\n', 'a\nc\n');
    expect(patch).toContain('-b');
    expect(patch).toContain('+c');
  });

  it('tracks .outline node ID diffs (move, reparent, completed, type, tags, add, remove)', () => {
    const vc = createVersionControl();
    const before: OutlineDoc = {
      rootNodes: [
        {
          id: 'P11111111111',
          text: 'Group A',
          children: [
            { id: 'N11111111111', text: 'First #a', nodeType: 'bullet', isCompleted: false },
            { id: 'N22222222222', text: 'Second', nodeType: 'checkbox', isCompleted: false },
            { id: 'N33333333333', text: 'Delete me', nodeType: 'bullet', isCompleted: false },
          ],
        },
        { id: 'P22222222222', text: 'Group B', children: [] },
      ],
    };
    const after: OutlineDoc = {
      rootNodes: [
        {
          id: 'P11111111111',
          text: 'Group A',
          children: [
            { id: 'N22222222222', text: 'Second updated', nodeType: 'checkbox', isCompleted: true },
          ],
        },
        {
          id: 'P22222222222',
          text: 'Group B',
          children: [
            { id: 'N11111111111', text: 'First #b', nodeType: 'checkbox', isCompleted: false },
            { id: 'N44444444444', text: 'Added', nodeType: 'bullet', isCompleted: false },
          ],
        },
      ],
    };

    const res = vc.diffOutline(before, after);
    const byId = new Map(res.entries.map((e) => [e.nodeId, e]));

    expect(byId.get('N11111111111')?.changes).toEqual(
      expect.arrayContaining(['text_changed', 'reparented', 'type_changed', 'tags_changed']),
    );
    expect(byId.get('N22222222222')?.changes).toEqual(
      expect.arrayContaining(['text_changed', 'moved', 'completed_toggled']),
    );
    expect(byId.get('N33333333333')?.changes).toEqual(['removed']);
    expect(byId.get('N44444444444')?.changes).toEqual(['added']);
  });

  it('diffs frontmatter properties and nested JSON paths', () => {
    const vc = createVersionControl();
    const fmBefore = '---\ntitle: Hello\nstatus: draft\ncount: 1\n---\nbody';
    const fmAfter = '---\ntitle: Hello\nstatus: final\ncount: "1"\nowner: core\n---\nbody';
    const fm = vc.diffFrontmatter(fmBefore, fmAfter);
    expect(fm.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'status', kind: 'changed', oldValue: 'draft', newValue: 'final' }),
        expect.objectContaining({ key: 'count', kind: 'type_changed' }),
        expect.objectContaining({ key: 'owner', kind: 'added', newValue: 'core' }),
      ]),
    );

    const json = vc.diffJson(
      { sidebar: { leftWidth: 250 }, items: ['a', 'b'] },
      { sidebar: { leftWidth: 300, rightOpen: true }, items: ['a', 'c'] },
    );
    expect(json.entries.map((e) => e.path).sort()).toEqual(['items[1]', 'sidebar.leftWidth', 'sidebar.rightOpen']);
  });

  it('performs 3-way merge with automatic non-overlapping merge and conflict detection', () => {
    const vc = createVersionControl();
    const base = 'L1\nL2\nL3';
    const localAuto = 'L1 local\nL2\nL3';
    const extAuto = 'L1\nL2\nL3 ext';
    const clean = vc.merge3(localAuto, base, extAuto);
    expect(clean.hasConflicts).toBe(false);
    expect(clean.mergedText).toBe('L1 local\nL2\nL3 ext');

    const localConflict = 'L1 mine\nL2\nL3';
    const extConflict = 'L1 theirs\nL2\nL3';
    const conflicted = vc.merge3(localConflict, base, extConflict);
    expect(conflicted.hasConflicts).toBe(true);
    expect(conflicted.conflicts.length).toBe(1);
    expect(conflicted.conflicts[0]?.local).toEqual(['L1 mine']);
    expect(conflicted.conflicts[0]?.external).toEqual(['L1 theirs']);
  });
});
