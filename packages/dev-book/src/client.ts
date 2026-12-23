/** devApi로 연 개발용 API를 부른다. 실패하면 서버가 보낸 문구로 던진다. */
export async function callApi<T>(base: string, method: string, input: unknown = {}): Promise<T> {
  const response = await fetch(`${base}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await response.json()) as { result: T } | { error: string };
  if ('error' in body) throw new Error(body.error);
  return body.result;
}
