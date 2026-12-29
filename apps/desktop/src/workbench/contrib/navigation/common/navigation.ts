import type { Target } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';

export const GoBack = defineCommand('navigation.back');
export const GoForward = defineCommand('navigation.forward');

export type Place = Pick<Target, 'uri' | 'sourceId' | 'anchor'>;
const MAX = 50;
const isSame = (a: Place, b: Place): boolean => a.uri === b.uri && a.sourceId === b.sourceId;

/** 보던 문서의 자취. 브라우저의 뒤로·앞으로처럼 */
export class PlaceHistory {
  private places: Place[] = [];
  private at = -1;

  /** 다른 문서로 갔다. 뒤로 갔다가 새로 가면 앞의 것은 버린다 */
  visit(place: Place): void {
    const current = this.places[this.at];
    if (current && isSame(current, place)) return;
    this.places = [...this.places.slice(0, this.at + 1), place].slice(-MAX);
    this.at = this.places.length - 1;
  }
  /** 떠나기 전에 고른 글이나 보던 자리를 적어 둔다 */
  remember(place: Place): void {
    const current = this.places[this.at];
    if (current && isSame(current, place)) this.places[this.at] = place;
  }
  move(by: -1 | 1): Place | null {
    const next = this.places[this.at + by];
    if (!next) return null;
    this.at += by;
    return next;
  }
  can(by: -1 | 1): boolean {
    return this.places[this.at + by] !== undefined;
  }
  forget(isGone: (place: Place) => boolean): void {
    const current = this.places[this.at];
    this.places = this.places.filter((place) => !isGone(place));
    this.at = current && this.places.includes(current) ? this.places.indexOf(current) : this.places.length - 1;
  }
}
