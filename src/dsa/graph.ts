export interface GraphNode {
  id: number;
  title: string;
  priority?: string;
  status?: string;
}

export interface GraphEdge {
  from: number; // prerequisite task id
  to: number;   // dependent task id
}

export interface TopologicalStep {
  step: number;
  action: 'init' | 'dequeue' | 'relax' | 'cycle_detected' | 'complete';
  description: string;
  queue: number[];
  orderSoFar: number[];
  inDegrees: Record<number, number>;
  activeNodeId: number | null;
}

export interface CycleDetectionResult {
  hasCycle: boolean;
  cyclePath: number[];
  cycleTitles: string[];
}

export interface TopologicalSortResult {
  success: boolean;
  order: number[];
  orderedNodes: GraphNode[];
  hasCycle: boolean;
  cyclePath: number[];
  cycleTitles: string[];
  steps: TopologicalStep[];
}

/**
 * Directed Graph for Project Task Dependencies
 * Implements:
 * 1. 3-color DFS Cycle Detection (White=0, Gray=1, Black=2)
 * 2. Kahn's Algorithm (BFS Topological Sort) with step-by-step execution trace
 */
export class DirectedTaskGraph {
  private nodes: Map<number, GraphNode> = new Map();
  private adj: Map<number, number[]> = new Map();
  private inDegree: Map<number, number> = new Map();

  constructor(nodes: GraphNode[] = [], edges: GraphEdge[] = []) {
    for (const node of nodes) {
      this.addNode(node);
    }
    for (const edge of edges) {
      this.addEdge(edge.from, edge.to);
    }
  }

  public addNode(node: GraphNode): void {
    if (!this.nodes.has(node.id)) {
      this.nodes.set(node.id, node);
      this.adj.set(node.id, []);
      this.inDegree.set(node.id, 0);
    }
  }

  public addEdge(prerequisiteId: number, dependentId: number): void {
    if (!this.nodes.has(prerequisiteId) || !this.nodes.has(dependentId)) return;
    const neighbors = this.adj.get(prerequisiteId)!;
    if (!neighbors.includes(dependentId)) {
      neighbors.push(dependentId);
      this.inDegree.set(dependentId, (this.inDegree.get(dependentId) ?? 0) + 1);
    }
  }

  public detectCycle(): CycleDetectionResult {
    const color = new Map<number, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=visited
    const parent = new Map<number, number | null>();

    for (const id of this.nodes.keys()) {
      color.set(id, 0);
      parent.set(id, null);
    }

    let cyclePath: number[] = [];

    const dfs = (u: number): boolean => {
      color.set(u, 1);
      const neighbors = this.adj.get(u) ?? [];
      for (const v of neighbors) {
        const vColor = color.get(v) ?? 0;
        if (vColor === 1) {
          // Back-edge discovered: reconstruct cycle path
          const path = [v];
          let curr: number | null | undefined = u;
          while (curr !== null && curr !== undefined && curr !== v) {
            path.push(curr);
            curr = parent.get(curr);
          }
          path.push(v);
          cyclePath = path.reverse();
          return true;
        }
        if (vColor === 0) {
          parent.set(v, u);
          if (dfs(v)) return true;
        }
      }
      color.set(u, 2);
      return false;
    };

    for (const id of this.nodes.keys()) {
      if (color.get(id) === 0) {
        if (dfs(id)) {
          return {
            hasCycle: true,
            cyclePath,
            cycleTitles: cyclePath.map((nodeId) => this.nodes.get(nodeId)?.title ?? `Task #${nodeId}`),
          };
        }
      }
    }

    return { hasCycle: false, cyclePath: [], cycleTitles: [] };
  }

  public topologicalSort(): TopologicalSortResult {
    const steps: TopologicalStep[] = [];
    let stepCounter = 0;

    const currentInDegree = new Map<number, number>(this.inDegree);
    const queue: number[] = [];
    const order: number[] = [];

    const snapshotDegrees = (): Record<number, number> => {
      const obj: Record<number, number> = {};
      for (const [k, v] of currentInDegree.entries()) {
        obj[k] = v;
      }
      return obj;
    };

    for (const [id, deg] of currentInDegree.entries()) {
      if (deg === 0) {
        queue.push(id);
      }
    }

    stepCounter += 1;
    steps.push({
      step: stepCounter,
      action: 'init',
      description: `Initialized Kahn's Queue with ${queue.length} zero-in-degree task(s): [${queue.map((id) => this.nodes.get(id)?.title ?? id).join(', ')}].`,
      queue: [...queue],
      orderSoFar: [],
      inDegrees: snapshotDegrees(),
      activeNodeId: null,
    });

    while (queue.length > 0) {
      const u = queue.shift()!;
      order.push(u);
      const uTitle = this.nodes.get(u)?.title ?? `Task #${u}`;

      stepCounter += 1;
      steps.push({
        step: stepCounter,
        action: 'dequeue',
        description: `Dequeued "${uTitle}" (in-degree 0) and appended to execution sequence.`,
        queue: [...queue],
        orderSoFar: [...order],
        inDegrees: snapshotDegrees(),
        activeNodeId: u,
      });

      const neighbors = this.adj.get(u) ?? [];
      for (const v of neighbors) {
        const nextDeg = (currentInDegree.get(v) ?? 0) - 1;
        currentInDegree.set(v, nextDeg);
        const vTitle = this.nodes.get(v)?.title ?? `Task #${v}`;

        if (nextDeg === 0) {
          queue.push(v);
        }

        stepCounter += 1;
        steps.push({
          step: stepCounter,
          action: 'relax',
          description: `Decremented in-degree of "${vTitle}" to ${nextDeg}${nextDeg === 0 ? ' -> enqueued into ready queue' : ''}.`,
          queue: [...queue],
          orderSoFar: [...order],
          inDegrees: snapshotDegrees(),
          activeNodeId: v,
        });
      }
    }

    if (order.length !== this.nodes.size) {
      const cycle = this.detectCycle();
      stepCounter += 1;
      steps.push({
        step: stepCounter,
        action: 'cycle_detected',
        description: `Circular dependency detected! ${cycle.cycleTitles.join(' -> ')}`,
        queue: [],
        orderSoFar: [...order],
        inDegrees: snapshotDegrees(),
        activeNodeId: null,
      });

      return {
        success: false,
        order,
        orderedNodes: order.map((id) => this.nodes.get(id)!).filter(Boolean),
        hasCycle: true,
        cyclePath: cycle.cyclePath,
        cycleTitles: cycle.cycleTitles,
        steps,
      };
    }

    stepCounter += 1;
    steps.push({
      step: stepCounter,
      action: 'complete',
      description: `Topological sort completed across ${order.length} tasks with zero cycles.`,
      queue: [],
      orderSoFar: [...order],
      inDegrees: snapshotDegrees(),
      activeNodeId: null,
    });

    return {
      success: true,
      order,
      orderedNodes: order.map((id) => this.nodes.get(id)!).filter(Boolean),
      hasCycle: false,
      cyclePath: [],
      cycleTitles: [],
      steps,
    };
  }
}
