import { Button } from 'design-kit/core/inputs/button';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ToggleReading } from '../../../common/readingMode';
import { Icon } from '../../icons';

export function ReadingButton({ isReading }: { isReading: boolean }) {
  const commands = useService(ICommandService);
  const title = isReading ? '편집으로 돌아가기' : '읽기 보기';
  return <Button variant={isReading ? 'subtle' : 'ghost'} size="icon" aria-label="읽기 보기" aria-pressed={isReading} title={`${title} (Ctrl+E)`} onClick={() => commands.run(ToggleReading)}><Icon name={isReading ? 'pencil' : 'eye'} /></Button>;
}
