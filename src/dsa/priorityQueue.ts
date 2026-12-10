export interface HeapItem<T> {
  id: string | number;
  label: string;
  priority: number;
  arrivalOrder: number;
  payload: T;
}

export interface HeapTraceStep {
  step: number;
  operation: 'insert' | 'siftUp' | 'extractMax' | 'siftDown' | 'complete';
  description: string;
  heapSnapshot: Array<{ id: string | number; label: string; priority: number }>;
  activeIndices: number[];
  swappedIndices: number[];
}

export const PRIORITY_WEIGHT: Record<string, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

/**
 * Binary Max-Heap Priority Queue
 * Higher priority value comes first; ties are broken by earlier arrivalOrder (smaller number).
 */
export class MaxHeapPriorityQueue<T> {
  private heap: HeapItem<T>[] = [];
  private steps: HeapTraceStep[] = [];
  private stepCounter = 0;

  constructor(initialItems: HeapItem<T>[] = []) {
    for (const item of initialItems) {
      this.insert(item);
    }
  }

  private isHigherPriority(a: HeapItem<T>, b: HeapItem<T>): boolean {
    if (a.priority !== b.priority) {
      return a.priority > b.priority;
    }
    return a.arrivalOrder < b.arrivalOrder;
  }

  private snapshot(
    operation: HeapTraceStep['operation'],
    description: string,
    activeIndices: number[] = [],
    swappedIndices: number[] = []
  ): void {
    this.stepCounter += 1;
    this.steps.push({
      step: this.stepCounter,
      operation,
      description,
      heapSnapshot: this.heap.map((item) => ({
        id: item.id,
        label: item.label,
        priority: item.priority,
      })),
      activeIndices,
      swappedIndices,
    });
  }

  public insert(item: HeapItem<T>): void {
    this.heap.push(item);
    const idx = this.heap.length - 1;
    this.snapshot('insert', `Inserted "${item.label}" (priority ${item.priority}) at index ${idx}.`, [idx]);
    this.siftUp(idx);
  }

  private siftUp(index: number): void {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this.isHigherPriority(this.heap[current], this.heap[parent])) {
        const temp = this.heap[current];
        this.heap[current] = this.heap[parent];
        this.heap[parent] = temp;
        this.snapshot(
          'siftUp',
          `Sifted up index ${current} ("${this.heap[parent].label}") swapped with parent index ${parent}.`,
          [parent, current],
          [parent, current]
        );
        current = parent;
      } else {
        break;
      }
    }
  }

  public peek(): HeapItem<T> | null {
    return this.heap.length > 0 ? this.heap[0] : null;
  }

  public extractMax(): HeapItem<T> | null {
    if (this.heap.length === 0) return null;
    if (this.heap.length === 1) {
      const only = this.heap.pop()!;
      this.snapshot('extractMax', `Extracted root "${only.label}" (priority ${only.priority}). Heap is now empty.`);
      return only;
    }

    const max = this.heap[0];
    const last = this.heap.pop()!;
    this.heap[0] = last;
    this.snapshot(
      'extractMax',
      `Extracted root "${max.label}" (priority ${max.priority}). Moved last node "${last.label}" to root index 0.`,
      [0]
    );
    this.siftDown(0);
    return max;
  }

  private siftDown(index: number): void {
    let current = index;
    const length = this.heap.length;

    while (true) {
      const left = 2 * current + 1;
      const right = 2 * current + 2;
      let highest = current;

      if (left < length && this.isHigherPriority(this.heap[left], this.heap[highest])) {
        highest = left;
      }
      if (right < length && this.isHigherPriority(this.heap[right], this.heap[highest])) {
        highest = right;
      }

      if (highest !== current) {
        const temp = this.heap[current];
        this.heap[current] = this.heap[highest];
        this.heap[highest] = temp;
        this.snapshot(
          'siftDown',
          `Sifted down index ${current} swapped with child index ${highest} ("${this.heap[current].label}").`,
          [current, highest],
          [current, highest]
        );
        current = highest;
      } else {
        break;
      }
    }
  }

  public size(): number {
    return this.heap.length;
  }

  public toHeapArray(): HeapItem<T>[] {
    return [...this.heap];
  }

  public drainSorted(): HeapItem<T>[] {
    const clone = new MaxHeapPriorityQueue<T>([]);
    clone.heap = [...this.heap];
    const ordered: HeapItem<T>[] = [];
    while (clone.size() > 0) {
      const next = clone.extractMax();
      if (next) ordered.push(next);
    }
    return ordered;
  }

  public getTrace(): HeapTraceStep[] {
    return [...this.steps];
  }
}
