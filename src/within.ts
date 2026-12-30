/** Thrown by `within`. */
export class TooLong extends Error {}

/** `work`, or TooLong when it has not settled after `ms`. The work itself goes on. */
export async function within<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new TooLong(`not done after ${ms} ms`)), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
