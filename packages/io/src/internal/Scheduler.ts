const _setImmediate: ((cb: () => void) => unknown) | undefined =
  typeof (globalThis as { setImmediate?: (cb: () => void) => unknown }).setImmediate === "function"
    ? (globalThis as { setImmediate: (cb: () => void) => unknown }).setImmediate
    : undefined;

const scheduleMacrotask: (task: () => void) => void = _setImmediate
  ? (task) => {
      _setImmediate(task);
    }
  : (task) => {
      setTimeout(task, 0);
    };

export interface Scheduler {
  scheduleTask(task: () => void): void;
}

export class AsyncScheduler implements Scheduler {
  private running                  = false;
  private tasks: Array<() => void> = [];

  private starveInternal(depth: number) {
    const toRun = this.tasks;
    this.tasks  = [];
    let i       = 0;
    try {
      for (; i < toRun.length; i++) {
        toRun[i]!();
      }
    } finally {
      if (i + 1 < toRun.length) {
        this.tasks = toRun.slice(i + 1).concat(this.tasks);
      }
      if (this.tasks.length === 0) {
        this.running = false;
      } else {
        this.starve(depth);
      }
    }
  }

  starve(depth = 0) {
    if (depth >= 512) {
      scheduleMacrotask(() => this.starveInternal(0));
    } else {
      queueMicrotask(() => this.starveInternal(depth + 1));
    }
  }

  scheduleTask(task: () => void) {
    this.tasks.push(task);
    if (!this.running) {
      this.running = true;
      this.starve();
    }
  }
}

export const defaultScheduler: Scheduler = new AsyncScheduler();

export class StagedScheduler implements Scheduler {
  private tasks: Array<() => void> = [];
  private deferred                 = false;

  scheduleTask(task: () => void) {
    if (this.deferred) {
      defaultScheduler.scheduleTask(task);
    } else {
      this.tasks.push(task);
    }
  }

  flush(shouldContinue: () => boolean = () => true) {
    let i = 0;
    try {
      // Bound synchronous work even when a suspended root has a runnable daemon.
      while (i < this.tasks.length && i < 1024 && shouldContinue()) {
        const task = this.tasks[i++]!;
        task();
      }
    } finally {
      const remaining = i < this.tasks.length ? this.tasks.slice(i) : null;
      this.tasks      = [];
      this.deferred   = true;
      if (remaining !== null) {
        for (const task of remaining) {
          defaultScheduler.scheduleTask(task);
        }
      }
    }
  }
}
