export class ListNode<T> {
  public data: T;
  public next: ListNode<T> | null = null;

  constructor(data: T) {
    this.data = data;
  }
}

export interface LinkedListTraceStep<T> {
  step: number;
  operation: 'append' | 'prepend' | 'insertAfter' | 'delete' | 'traverse';
  description: string;
  nodes: T[];
  activeIndex: number | null;
}

/**
 * Singly Linked List implementation
 * Powers Ticket History chains, Sequential Project Task chains, and Patient Visit records.
 */
export class SinglyLinkedList<T extends { id: string | number; label?: string }> {
  public head: ListNode<T> | null = null;
  public tail: ListNode<T> | null = null;
  private length = 0;
  private trace: LinkedListTraceStep<T>[] = [];
  private stepCount = 0;

  private record(operation: LinkedListTraceStep<T>['operation'], description: string, activeIndex: number | null): void {
    this.stepCount += 1;
    this.trace.push({
      step: this.stepCount,
      operation,
      description,
      nodes: this.toArray(),
      activeIndex,
    });
  }

  public append(data: T): void {
    const node = new ListNode(data);
    if (!this.head) {
      this.head = node;
      this.tail = node;
    } else if (this.tail) {
      this.tail.next = node;
      this.tail = node;
    }
    this.length += 1;
    this.record('append', `Appended node "${data.label ?? data.id}" to tail (length ${this.length}).`, this.length - 1);
  }

  public prepend(data: T): void {
    const node = new ListNode(data);
    if (!this.head) {
      this.head = node;
      this.tail = node;
    } else {
      node.next = this.head;
      this.head = node;
    }
    this.length += 1;
    this.record('prepend', `Prepended node "${data.label ?? data.id}" as new head.`, 0);
  }

  public insertAfter(targetId: string | number, data: T): boolean {
    let curr = this.head;
    let idx = 0;
    while (curr) {
      if (curr.data.id === targetId) {
        const node = new ListNode(data);
        node.next = curr.next;
        curr.next = node;
        if (curr === this.tail) {
          this.tail = node;
        }
        this.length += 1;
        this.record('insertAfter', `Inserted "${data.label ?? data.id}" after node at index ${idx}.`, idx + 1);
        return true;
      }
      curr = curr.next;
      idx += 1;
    }
    return false;
  }

  public deleteById(id: string | number): boolean {
    if (!this.head) return false;

    if (this.head.data.id === id) {
      const removed = this.head.data;
      this.head = this.head.next;
      if (!this.head) this.tail = null;
      this.length -= 1;
      this.record('delete', `Deleted head node "${removed.label ?? removed.id}".`, 0);
      return true;
    }

    let prev = this.head;
    let curr = this.head.next;
    let idx = 1;
    while (curr) {
      if (curr.data.id === id) {
        prev.next = curr.next;
        if (curr === this.tail) {
          this.tail = prev;
        }
        this.length -= 1;
        this.record('delete', `Unlinked node "${curr.data.label ?? curr.data.id}" at index ${idx}.`, Math.max(0, idx - 1));
        return true;
      }
      prev = curr;
      curr = curr.next;
      idx += 1;
    }
    return false;
  }

  public traverseWithTrace(): T[] {
    const result: T[] = [];
    let curr = this.head;
    let idx = 0;
    while (curr) {
      result.push(curr.data);
      this.record('traverse', `Visited node[${idx}]: "${curr.data.label ?? curr.data.id}" -> ${curr.next ? 'next' : 'NULL'}.`, idx);
      curr = curr.next;
      idx += 1;
    }
    return result;
  }

  public toArray(): T[] {
    const result: T[] = [];
    let curr = this.head;
    while (curr) {
      result.push(curr.data);
      curr = curr.next;
    }
    return result;
  }

  public size(): number {
    return this.length;
  }

  public getTrace(): LinkedListTraceStep<T>[] {
    return [...this.trace];
  }
}
