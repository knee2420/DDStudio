import type { ConversationSummary } from 'agent-ui';
import type { ConversationAction } from 'agent-ui/react';
import { Copy, Settings } from 'lucide-react';
import { useCallback } from 'react';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { OpenAgentSettings } from '../../agentSettings/common/agentSettings';
import { IChatService } from '../common/chatService';

/**
 * 목록 행 ⋮ 메뉴와 채팅 헤더 ⋮ 메뉴가 공유하는 앱 레벨 추가 액션.
 * 향후 Split(중앙 분할 탭) 및 Fork(version-control 연계 분기)도 이 슬롯에 바로 꽂는다.
 */
export function useSessionExtraActions(): (item: ConversationSummary) => readonly ConversationAction[] {
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const notifications = useService(INotificationService);

  return useCallback(
    (item: ConversationSummary): readonly ConversationAction[] => [
      {
        id: 'copy-markdown',
        label: '대화 복사',
        icon: Copy,
        onSelect: () => {
          void chat
            .formatMarkdown(item.id)
            .then((text) => navigator.clipboard.writeText(text))
            .then(
              () => notifications.info('대화 내용을 클립보드에 복사했습니다'),
              (error: unknown) => notifications.error(error, '대화를 복사하지 못했습니다'),
            );
        },
      },
      {
        id: 'agent-settings',
        label: '에이전트 설정',
        icon: Settings,
        separatorBefore: true,
        onSelect: () => void commands.run(OpenAgentSettings),
      },
    ],
    [chat, commands, notifications],
  );
}
