import { Disposable } from '../../../../../base/common/lifecycle';
import { watchMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import { addToTool } from '../../../../../platform/agentTasks/node/toolTally';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { ITelemetryService } from '../../../../../platform/telemetry/common/telemetry';
import { observeEngine } from '../../common/agent/engineMeter';

/** 본체에서 부른 문서 엔진. 에이전트의 도구가 부른 것은 그 도구의 줄에도 더한다 */
class EngineMeter extends Disposable {
  constructor(telemetry: ITelemetryService) {
    super();
    if (!telemetry.enabled) return;
    this.register(
      watchMarkdownEngine((call) => {
        observeEngine(telemetry, call);
        const name = `engine_${call.operation}`;
        addToTool({ [`${name}_count`]: 1, [`${name}_ms`]: call.durationMs, [`${name}_chars`]: call.chars });
      }),
    );
  }
}
hostContributions.register('engineMeter', EngineMeter, [ITelemetryService]);
