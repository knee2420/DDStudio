import { Disposable } from '../../../../base/common/lifecycle';
import type { ISettingsService, Setting } from '../../../../platform/settings/common/settings';
import { fontToCss, LOOK_AMOUNTS, LOOK_FONTS } from '../common/editorLook';

/** 설정을 편집기의 CSS 변수에 잇는다. 처음 값이면 변수를 비워 편집기의 기본을 따른다 */
export class ApplyEditorLook extends Disposable {
  constructor(private readonly settings: ISettingsService) {
    super();
    for (const { setting, variable, toCss } of LOOK_AMOUNTS) this.follow(setting, variable, toCss);
    for (const { setting, variable, fallback } of LOOK_FONTS) this.follow(setting, variable, (name) => fontToCss(name, fallback));
  }

  private follow<T>(setting: Setting<T>, variable: string, toCss: (value: T) => string): void {
    const { style } = document.documentElement;
    const value = this.settings.observe(setting);
    const apply = () => {
      const now = value.get();
      if (now === setting.initial) style.removeProperty(variable);
      else style.setProperty(variable, toCss(now));
    };
    apply();
    this.register(value.onDidChange(apply));
  }
}
