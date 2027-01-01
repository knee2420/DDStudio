import './export.css';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Radio, RadioGroup } from 'design-kit/core/inputs/radio-group';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { Switch } from 'design-kit/core/inputs/switch';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle, INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { IEditorService } from '../../../services/editor/common/editorService';
import { EXPORT_FORMATS, ExportPaper, ExportSetting, getExportExtras, IExportService, type ExportRequest } from '../common/export';

/** 형식을 고르고, 나올 모양을 보고, 저장한다 */
export function ExportDialog() {
  const exporter = useService(IExportService);
  const request = useObservable(exporter.asking);
  return (
    <Dialog.Root open={request !== null} onOpenChange={(open) => !open && exporter.ask(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup className="app-export">{request && <Body request={request} />}</Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Body({ request }: { request: ExportRequest }) {
  const exporter = useService(IExportService);
  const settings = useService(ISettingsService);
  const notifications = useService(INotificationService);
  const editors = useService(IEditorService);
  const options = useObservable(settings.observe(ExportSetting));
  const { format, paper, contents, extras } = options;
  const [preview, setPreview] = useState<{ html: string | null; error: unknown }>({ html: null, error: null });
  const [isBusy, setIsBusy] = useState(false);
  const info = EXPORT_FORMATS.find((each) => each.id === format)!;
  const change = (next: Partial<typeof options>) => settings.set(ExportSetting, { ...options, ...next });

  useEffect(() => {
    let left = false;
    exporter.prepare(request, { extras, paper, contents }).then((document) => exporter.preview(document)).then((html) => !left && setPreview({ html, error: null }), (error: unknown) => !left && setPreview({ html: null, error }));
    return () => void (left = true);
  }, [exporter, request, extras, paper, contents]);

  const save = async (place: 'beside' | 'pick') => {
    setIsBusy(true);
    try {
      const { uri, path } = await exporter.run(await exporter.prepare(request, { extras, paper, contents: contents && info.hasPages }), format, place);
      if (uri === null && path === null) return;
      exporter.ask(null);
      notifications.info(`${info.title}로 내보냈습니다`, { detail: uri ?? path!, ...(uri !== null && format !== 'epub' && { action: { label: '열기', run: () => void editors.open({ uri, sourceId: null, anchor: null }) } }) });
    } catch (error) {
      notifications.error(error, '내보내지 못했습니다');
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <>
      <Dialog.Title>내보내기</Dialog.Title>
      <Dialog.Description>{request.uris.length === 1 ? request.title : `「${request.title}」 문서 ${request.uris.length}개를 하나로 묶습니다`}</Dialog.Description>
      <div className="app-export-body">
        <div className="app-export-options">
          <RadioGroup aria-label="형식" value={format} onValueChange={(next) => change({ format: next as typeof format })}>
            {EXPORT_FORMATS.map((each) => <label key={each.id} className="dd-radio-row"><Radio value={each.id} />{each.title}</label>)}
          </RadioGroup>
          {info.hasPages && (
            <label>종이
              <OptionSelect label="종이" value={paper} options={ExportPaper.options.map((each) => ({ value: each, label: each }))} onChange={(next) => change({ paper: next })} />
            </label>
          )}
          {info.hasPages && <label>차례 넣기<Switch checked={contents} onCheckedChange={(checked) => change({ contents: checked })} /></label>}
          {getExportExtras().map(({ id, label, initial }) => <label key={id}>{label}<Switch checked={extras[id] ?? initial} onCheckedChange={(checked) => change({ extras: { ...extras, [id]: checked } })} /></label>)}
        </div>
        <div className="app-export-preview">
          {preview.error ? <p role="alert">{errorTitle(preview.error)}</p> : preview.html === null ? <Spinner label="미리 보기 만드는 중" /> : <iframe title="미리 보기" sandbox="" srcDoc={preview.html} />}
        </div>
      </div>
      <Dialog.Footer>
        <Dialog.Close render={<Button variant="ghost" />}>닫기</Dialog.Close>
        <Button variant="outline" disabled={isBusy} onClick={() => void save('pick')}>다른 곳에 저장…</Button>
        <Button variant="primary" disabled={isBusy} onClick={() => void save('beside')}>{isBusy ? '만드는 중…' : '문서 옆에 저장'}</Button>
      </Dialog.Footer>
    </>
  );
}
