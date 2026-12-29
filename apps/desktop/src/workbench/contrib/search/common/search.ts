import { ObservableValue } from '../../../../base/common/observable';

export const SEARCH_VIEW = 'search';
/** 다른 기능이 찾아 달라고 한 말 */
export const asked = new ObservableValue<{ text: string } | null>(null);
