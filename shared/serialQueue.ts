export interface SerialQueue {
  <T>(task: () => Promise<T>): Promise<T>
  idle(): Promise<void>
}

/** 创建按入队顺序严格串行执行的异步任务队列，单个任务失败不阻塞后续任务。 */
export function createSerialQueue(): SerialQueue {
  let tail: Promise<void> = Promise.resolve()
  const enqueue = (<T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task)
    tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }) as SerialQueue
  enqueue.idle = () => tail
  return enqueue
}
