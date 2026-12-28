/** 큰 파일이 한꺼번에 메모리에 올라오지 않도록 */
const AT_ONCE = 16;

/** 모두에게 일을 한다. 하나가 실패하면 새로 시작하지 않고, 하던 것이 끝난 뒤 던진다 */
export async function eachInParallel<T>(items: Iterable<T>, work: (item: T) => Promise<void>): Promise<void> {
  const left = [...items].reverse();
  const worker = async () => {
    while (left.length > 0) {
      try {
        await work(left.pop()!);
      } catch (error) {
        left.length = 0;
        throw error;
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: AT_ONCE }, worker));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}
