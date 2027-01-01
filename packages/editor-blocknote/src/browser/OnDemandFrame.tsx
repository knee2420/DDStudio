import { Pressable } from 'design-kit/core/inputs/pressable';
import { useState, type IframeHTMLAttributes } from 'react';
import type { MessageKey } from '../common/messageKey';
import type { EditorServices } from '../common/services';
import { message } from './messages';
import './media.css';

interface OnDemandFrameProps extends IframeHTMLAttributes<HTMLIFrameElement> {
  /** 띄울 주소. 없으면 띄울 수 없는 주소다 */
  src: string | undefined;
  /** 사람이 적은 주소 */
  address: string;
  openLabel: MessageKey;
  services: EditorServices;
}

/**
 * 바깥 웹 페이지를 담는 상자. 하나마다 프로세스가 따로 생겨 100MB가 넘게 쓰므로, 누르기 전에는 띄우지 않고 닫으면 돌려준다.
 * 문서를 여는 것만으로 바깥에 접속하지도 않는다
 */
export function OnDemandFrame({ src, address, openLabel, services, ...frame }: OnDemandFrameProps) {
  // 주소를 바꾸면 다시 닫힌다
  const [opened, setOpened] = useState<string | null>(null);
  const isOpen = src !== undefined && opened === src;
  return (
    <div className="dd-media" data-open={isOpen || undefined}>
      {isOpen && <iframe {...frame} src={src} title={address} />}
      {src !== undefined && !isOpen && (
        <Pressable className="dd-media-open" onClick={() => setOpened(src)}>
          <strong>{message(services, openLabel)}</strong>
          <span>{hostOf(src)}</span>
        </Pressable>
      )}
      <div className="dd-media-name">
        <span>{address}</span>
        {isOpen && <Pressable onClick={() => setOpened(null)}>{message(services, 'embed.close')}</Pressable>}
      </div>
    </div>
  );
}

const hostOf = (src: string) => URL.parse(src)?.hostname.replace(/^www\./, '') ?? src;
