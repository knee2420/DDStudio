import type { EngineCall } from '../../../../../editor/common/markdownEngine';
import type { ITelemetryService } from '../../../../../platform/telemetry/common/telemetry';

/** 문서 엔진은 글자를 칠 때마다 불릴 수 있어 2초씩 모아 남긴다 */
export function observeEngine(telemetry: ITelemetryService, { operation, durationMs, chars, blocks }: EngineCall): void {
  telemetry.observe('editor.engine_ms', durationMs, { by: { operation }, about: { chars, blocks } });
}
