import { Spinner } from 'design-kit/core/display/spinner';
import { lazy, Suspense, useCallback, useState, type ComponentType } from 'react';
import type { ProviderInfo, ViewProps } from '../contract/types';
import { pickProvider } from '../core/pickProvider';
import { LanguageContext, useMessages, type Language } from '../parts/messages';
import '../parts/parts.css';

export type ViewProvider = ProviderInfo & { load: () => Promise<{ default: ComponentType<ViewProps> }> };

export interface RendererViewProps extends Omit<ViewProps, 'onError' | 'markers'> {
  providers: readonly ViewProvider[];
  markers?: ViewProps['markers'];
  onError?: (message: string) => void;
  language?: Language;
}

const views = new WeakMap<ViewProvider, ComponentType<ViewProps>>();
function viewOf(provider: ViewProvider) {
  let view = views.get(provider);
  if (!view) views.set(provider, (view = lazy(provider.load)));
  return view;
}
const NO_MARKERS: ViewProps['markers'] = [];

function Notice({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="renderer-notice" role="alert">
      <strong>{title}</strong>
      <small>{detail}</small>
    </div>
  );
}

function Content({ providers, markers = NO_MARKERS, onError, language: _, ...view }: RendererViewProps) {
  const m = useMessages();
  const [failure, setFailure] = useState<string>();
  const report = useCallback(
    (message: string) => {
      setFailure(message);
      onError?.(message);
    },
    [onError],
  );
  const provider = pickProvider(providers, view.source);
  if (!provider) return <Notice title={m.unsupported} detail={view.source.name} />;
  if (failure !== undefined) return <Notice title={m.broken} detail={view.source.name} />;
  const View = viewOf(provider);
  return (
    <Suspense fallback={<div className="renderer-notice"><Spinner label={m.loading} /></div>}>
      <View {...view} markers={markers} onError={report} />
    </Suspense>
  );
}

/** 파일 하나를 읽기 전용으로 보여 준다. 알맞은 provider를 스스로 고른다. */
export function RendererView(props: RendererViewProps) {
  return (
    <LanguageContext value={props.language ?? 'ko'}>
      <div className="renderer-view">
        <Content key={props.source.id} {...props} />
      </div>
    </LanguageContext>
  );
}
