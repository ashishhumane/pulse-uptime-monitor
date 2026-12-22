import { log } from "./log.ts";

export function poll(
  name: string,
  interval: number,
  task: () => Promise<void>,
) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let active: Promise<void>;
  function tick() {
    active = Promise.resolve()
      .then(task)
      .catch(() => {
        log.error({ task: name }, "Scheduled task failed");
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, interval);
      });
  }
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    return active;
  };
}

export function onceAsync(task: () => Promise<void>) {
  let running: Promise<void> | undefined;
  return () => (running ??= Promise.resolve().then(task));
}

export function onShutdown(service: string, close: () => Promise<void>) {
  const stop = onceAsync(async () => {
    log.info({ service }, "Draining");
    const deadline = setTimeout(() => {
      log.error({ service }, "Shutdown timed out");
      process.exit(1);
    }, 150000);
    deadline.unref();
    try {
      await close();
      log.info({ service }, "Stopped");
    } catch {
      log.error({ service }, "Shutdown failed");
      process.exitCode = 1;
    } finally {
      if (process.connected) process.disconnect();
    }
  });
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (process.connected) {
    process.on("message", (message) => {
      if (message === "shutdown") void stop();
    });
    process.on("disconnect", stop);
  }
}

const pending = new Set<Promise<void>>();
export function background(name: string, task: Promise<void>) {
  const work = task.catch(() => {
    log.error({ task: name }, "Background task failed");
  });
  pending.add(work);
  void work.finally(() => pending.delete(work));
}
export async function drainBackground() {
  await Promise.allSettled([...pending]);
}
