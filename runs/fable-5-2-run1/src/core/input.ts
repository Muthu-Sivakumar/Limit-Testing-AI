/** Keyboard-only input: held keys, per-frame presses, and double-tap detection for dashing.
 * Movement is on the arrow keys (Left/Right move, Down drops), Space jumps. */
const DOUBLE_TAP_MS = 260;
const CAPTURED = new Set([
  'Space', 'F3', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Enter',
]);

export class Input {
  private held = new Set<string>();
  private queue: string[] = [];
  private lastTap = new Map<string, number>();
  /** -1 / +1 when a double-tap on Left / Right was detected this frame, else 0. */
  dashDir = 0;
  onFirstKey: (() => void) | null = null;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (CAPTURED.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.onFirstKey?.();
      this.held.add(e.code);
      this.queue.push(e.code);
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const now = e.timeStamp;
        const prev = this.lastTap.get(e.code) ?? -1e9;
        if (now - prev <= DOUBLE_TAP_MS) {
          this.dashDir = e.code === 'ArrowLeft' ? -1 : 1;
          this.lastTap.set(e.code, -1e9);
        } else {
          this.lastTap.set(e.code, now);
        }
        // Tapping the other direction cancels a pending double-tap.
        this.lastTap.set(e.code === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft', -1e9);
      }
    });
    target.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
    });
    target.addEventListener('blur', () => this.held.clear());
  }

  down(code: string): boolean {
    return this.held.has(code);
  }
  /** Keys pressed since the last call; clears the queue. */
  drain(): string[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }
  consumeDash(): number {
    const d = this.dashDir;
    this.dashDir = 0;
    return d;
  }
}
