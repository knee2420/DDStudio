import type { CommentMaterial } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useRef, useState, type ReactNode } from 'react';
import { materialDrop, MaterialList, useMentions, withMaterials } from '../../../browser/materials';
import type { QuickGroup } from '../common/prompts';

interface InstructionFormProps {
  label: string;
  groups: readonly QuickGroup[];
  initial?: string;
  /** 있으면 `@`로 자료를 붙일 수 있다 */
  given?: readonly CommentMaterial[];
  /** 실행 단추 옆에 */
  options?: ReactNode;
  onRun: (instruction: string, materials: readonly CommentMaterial[]) => void;
  onClose: () => void;
}
/** 어떻게 고칠지 적거나, 자주 쓰는 말을 고른다. `@`로 볼 자료를 붙인다. Enter로 보내고 Esc로 닫는다 */
export function InstructionForm({ label, groups, initial = '', given, options, onRun, onClose }: InstructionFormProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [materials, setMaterials] = useState(given ?? []);
  const attach = (added: readonly CommentMaterial[]) => setMaterials((before) => withMaterials(before, ...added));
  const mentions = useMentions({ area, onAttach: (material) => attach([material]) }, initial);
  const text = mentions.text.trim();
  const run = () => text !== '' && onRun(text, materials);
  return (
    <form className="app-instruction" onSubmit={(event) => { event.preventDefault(); run(); }} onKeyDown={(event) => event.key === 'Escape' && (event.stopPropagation(), onClose())} {...(given && materialDrop(attach))}>
      <div className="app-instruction-field">
        <Textarea
          size="sm"
          ref={area}
          autoFocus
          rows={2}
          aria-label={label}
          placeholder={given ? `${label} (@로 자료)` : label}
          {...mentions.field}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || (given && mentions.onKey(event))) return;
            if (event.key !== 'Enter' || event.shiftKey) return;
            event.preventDefault();
            run();
          }}
        />
        {given && mentions.menu}
      </div>
      <MaterialList materials={materials} onRemove={(index) => setMaterials(materials.filter((_, at) => at !== index))} />
      <footer>
        {given && <Button size="xs" variant="ghost" aria-label="자료 부르기" title="자료 부르기 (@)" onClick={mentions.call}>@</Button>}
        {options}
        <Button type="submit" size="xs" variant="primary" disabled={text === ''}>실행</Button>
      </footer>
      {groups.map(({ title, items }) => (
        <fieldset key={title}>
          <legend>{title}</legend>
          {items.map((item) => <Button key={item.label} size="xs" variant="outline" onClick={() => onRun(item.instruction, materials)}>{item.label}</Button>)}
        </fieldset>
      ))}
    </form>
  );
}
