const date = new Intl.DateTimeFormat('ko', { year: 'numeric', month: 'numeric', day: 'numeric' });

/** 「3분 전」. 일주일이 넘으면 날짜 */
export function agoText(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}일 전` : date.format(at);
}
