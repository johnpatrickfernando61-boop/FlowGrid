export interface QueueTraceStep<T> {
  step: number;
  operation: 'enqueue' | 'dequeue' | 'peek';
  description: string;
  queueSnapshot: T[];
  highlightedId?: string | number;
}

/**
 * First-In, First-Out (FIFO) Queue implementation
 * Used for regular Clinic Appointment arrival sequencing and BFS/Kahn queues.
 */
export class FIFOQueue<T extends { id?: string | number; label?: string }> {
  private items: T[] = [];
  private trace: QueueTraceStep<T>[] = [];
  private stepCount = 0;

  constructor(initial: T[] = []) {
    for (const item of initial) {
      this.enqueue(item);
    }
  }

  private record(operation: QueueTraceStep<T>['operation'], description: string, highlightedId?: string | number): void {
    this.stepCount += 1;
    this.trace.push({
      step: this.stepCount,
      operation,
      description,
      queueSnapshot: [...this.items],
      highlightedId,
    });
  }

  public enqueue(item: T): void {
    this.items.push(item);
    this.record('enqueue', `Enqueued "${item.label ?? item.id ?? 'item'}" at rear (index ${this.items.length - 1}).`, item.id);
  }

  public dequeue(): T | null {
    if (this.items.length === 0) return null;
    const front = this.items.shift()!;
    this.record('dequeue', `Dequeued front item "${front.label ?? front.id ?? 'item'}". Remaining size: ${this.items.length}.`, front.id);
    return front;
  }

  public peek(): T | null {
    const front = this.items.length > 0 ? this.items[0] : null;
    if (front) {
      this.record('peek', `Peeked front item "${front.label ?? front.id ?? 'item'}".`, front.id);
    }
    return front;
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public size(): number {
    return this.items.length;
  }

  public toArray(): T[] {
    return [...this.items];
  }

  public getTrace(): QueueTraceStep<T>[] {
    return [...this.trace];
  }
}
