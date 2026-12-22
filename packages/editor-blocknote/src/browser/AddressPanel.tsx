import { FilePanel, useBlockNoteEditor, useComponentsContext, type FilePanelProps } from '@blocknote/react';
import { useState } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';
import { message } from './messages';
import { viewContributionsOf } from './viewContribution';

/** 파일이나 주소를 넣는 창. BlockNote의 file panel이다. 북마크처럼 웹 주소만 받는 블록은 주소 칸만 보인다 */
export function AddressPanel({ blockId }: FilePanelProps) {
  const editor = useBlockNoteEditor() as unknown as DocumentEditor;
  const type = editor.getBlock(blockId)?.type as string | undefined;
  const onAddress = viewContributionsOf(editor).find((contribution) => type && contribution.onAddress?.[type])?.onAddress?.[type!];
  if (!onAddress) return <FilePanel blockId={blockId} />;
  const name = message(editor.services, 'source.address');
  return <FilePanel blockId={blockId} defaultOpenTab={name} tabs={[{ name, tabPanel: <AddressTab editor={editor} onSubmit={(address) => onAddress(editor, blockId, address)} /> }]} />;
}

function AddressTab({ editor, onSubmit }: { editor: DocumentEditor; onSubmit: (address: string) => void }) {
  const { FilePanel, Generic } = useComponentsContext()!;
  const [address, setAddress] = useState('');
  return (
    <FilePanel.TabPanel className="bn-tab-panel">
      <Generic.Form.Root
        onSubmit={() => onSubmit(address.trim())}
        submitButton={
          <FilePanel.Button className="bn-button" type="submit">
            {message(editor.services, 'source.insert')}
          </FilePanel.Button>
        }
      >
        <FilePanel.TextInput autoFocus className="bn-text-input" placeholder={message(editor.services, 'source.address')} value={address} onChange={(event) => setAddress(event.currentTarget.value)} />
      </Generic.Form.Root>
    </FilePanel.TabPanel>
  );
}
