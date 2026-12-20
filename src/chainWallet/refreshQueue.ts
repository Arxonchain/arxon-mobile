// A request arriving during a scan needs a later read. Collapse bursts into one trailing scan.
export function refreshQueue(scan: () => Promise<void>) {
  let running: Promise<void> | undefined;
  let pending = false;
  return function refresh(): Promise<void> {
    if (running) {
      pending = true;
      return running;
    }
    running = Promise.resolve().then(async () => {
      try {
        do {
          pending = false;
          try {
            await scan();
          } catch (error) {
            if (!pending) throw error;
          }
        } while (pending);
      } finally {
        running = undefined;
      }
    });
    return running;
  };
}
