import './sendMenu.css';
import type { ReplyBlock } from 'agent-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import type { DragEvent } from 'react';
import { MARKDOWN_DRAG_TYPE } from '../../editor/browser/documentDrops';
import { BlockedError, IEntitlementService } from '../../platform/entitlement/common/entitlement';
import type { Feature } from '../../platform/entitlement/common/features';
import { useService, useServices } from '../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../platform/notification/common/notification';
import { Icon } from '../../workbench/browser/icons';
import { PlanLock } from '../../workbench/browser/menuItems';
import { getSendTargets, type SendPlace } from '../common/sendTargets';

/** 보낼 글과, 메뉴를 띄울 자리 */
export interface SendRequest {
  text: string;
  /** 단추는 마우스가 떠나면 사라지므로 누른 때의 자리를 적어 둔다 */
  box: DOMRect;
}
const TITLES: Readonly<Record<ReplyBlock['kind'] | 'reply', string>> = { section: '이 절 보내기', paragraph: '이 문단 보내기', item: '이 항목 보내기', reply: '답 보내기' };

/** 누르면 고르는 메뉴, Shift와 누르면 지금 문서에 바로. 끌어서 본문에 놓을 수도 있다 */
export function SendButton({ kind, read, onOpen }: { kind: keyof typeof TITLES; read: () => string; onOpen: (request: SendRequest) => void }) {
  const send = useSend();
  const drag = (event: DragEvent) => {
    event.dataTransfer.setData(MARKDOWN_DRAG_TYPE, read());
    event.dataTransfer.setData('text/plain', read());
    event.dataTransfer.effectAllowed = 'copy';
  };
  return (
    <Button size="icon" variant="ghost" draggable aria-label={TITLES[kind]} title={`${TITLES[kind]} (Shift+클릭: 지금 문서에 바로)`} onDragStart={drag}
      onClick={(event) => {
        const text = read();
        const [first] = getPlaces(send.services);
        if (event.shiftKey && first) void send.run(first.place, first.feature, text);
        else onOpen({ text, box: event.currentTarget.getBoundingClientRect() });
      }}
    ><Icon name="send-to" size={14} /></Button>
  );
}

const getPlaces = (services: ReturnType<typeof useServices>) => getSendTargets().flatMap(({ id, group, icon, feature, places }) => places(services).map((place) => ({ key: `${id}/${place.key}`, group, icon, feature, place })));

function useSend() {
  const services = useServices();
  const entitlements = useService(IEntitlementService);
  const notifications = useService(INotificationService);
  const isLocked = (feature: Feature | undefined) => feature !== undefined && !entitlements.has(feature);
  const run = async ({ send }: SendPlace, feature: Feature | undefined, text: string) => {
    try {
      if (feature) entitlements.require(feature);
      notifications.info(await send(services, text));
    } catch (error) {
      // 요금제에 막힌 것은 창으로 이미 안내했다
      if (!(error instanceof BlockedError)) notifications.error(error, '보내지 못했습니다');
    }
  };
  return { services, isLocked, run };
}

export function SendMenu({ request, onQuote, onClose }: { request: SendRequest | null; /** 대화 안에서만 준다 */ onQuote?: (text: string) => void; onClose: () => void }) {
  const send = useSend();
  if (!request) return null;
  const places = getPlaces(send.services);
  const items = (group: 'document' | 'other') =>
    places.filter((each) => each.group === group).map(({ key, icon, feature, place }) => (
      <Menu.Item key={key} onClick={() => void send.run(place, feature, request.text)}>
        <Icon name={icon} size={14} /><span>{place.label}</span>{place.hint && <small>{place.hint}</small>}{send.isLocked(feature) && <PlanLock />}
      </Menu.Item>
    ));
  return (
    <Menu.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Menu.Portal>
        <Menu.Positioner anchor={{ getBoundingClientRect: () => request.box }} align="end" side="bottom">
          <Menu.Popup className="app-send-menu" aria-label="보낼 곳">
            {items('document')}
            {items('document').length > 0 && <Menu.Separator />}
            {items('other')}
            {places.length === 0 && <p className="app-send-none">문서를 열면 거기로 보낼 수 있습니다</p>}
            {onQuote && <Menu.Item onClick={() => onQuote(request.text)}><Icon name="quote" size={14} /><span>대화에 다시 붙이기</span></Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
