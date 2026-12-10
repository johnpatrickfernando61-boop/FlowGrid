import { PRIORITY_WEIGHT } from './priorityQueue.ts';

export type SchedulingAlgorithm = 'FCFS' | 'SJF' | 'PRIORITY' | 'ROUND_ROBIN';

export interface SchedulableTask {
  id: number;
  title: string;
  durationHours: number;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  arrivalOrder: number;
  status?: string;
}

export interface GanttSegment {
  taskId: number;
  title: string;
  priority: string;
  startHour: number;
  endHour: number;
  durationHours: number;
}

export interface ScheduledTaskMetric {
  taskId: number;
  title: string;
  priority: string;
  burstTime: number;
  arrivalTime: number;
  startTime: number;
  completionTime: number;
  turnaroundTime: number;
  waitingTime: number;
}

export interface SchedulingStep {
  step: number;
  clockHour: number;
  selectedTaskId: number;
  selectedTitle: string;
  reason: string;
  readyQueueIds: number[];
}

export interface SchedulingResult {
  algorithm: SchedulingAlgorithm;
  quantum?: number;
  segments: GanttSegment[];
  metrics: ScheduledTaskMetric[];
  steps: SchedulingStep[];
  averageWaitingTime: number;
  averageTurnaroundTime: number;
  totalMakespanHours: number;
}

function finalizeMetrics(
  tasks: SchedulableTask[],
  segments: GanttSegment[],
  algorithm: SchedulingAlgorithm,
  steps: SchedulingStep[],
  quantum?: number
): SchedulingResult {
  const firstStart = new Map<number, number>();
  const lastEnd = new Map<number, number>();

  for (const seg of segments) {
    if (!firstStart.has(seg.taskId)) {
      firstStart.set(seg.taskId, seg.startHour);
    }
    lastEnd.set(seg.taskId, Math.max(lastEnd.get(seg.taskId) ?? 0, seg.endHour));
  }

  const metrics: ScheduledTaskMetric[] = tasks.map((task) => {
    const startTime = firstStart.get(task.id) ?? 0;
    const completionTime = lastEnd.get(task.id) ?? 0;
    const arrivalTime = 0; // normalized batch arrival for project sprint scheduling
    const turnaroundTime = completionTime - arrivalTime;
    const waitingTime = Math.max(0, turnaroundTime - task.durationHours);

    return {
      taskId: task.id,
      title: task.title,
      priority: task.priority,
      burstTime: task.durationHours,
      arrivalTime,
      startTime,
      completionTime,
      turnaroundTime,
      waitingTime,
    };
  });

  const count = metrics.length || 1;
  const totalWait = metrics.reduce((sum, m) => sum + m.waitingTime, 0);
  const totalTurnaround = metrics.reduce((sum, m) => sum + m.turnaroundTime, 0);
  const totalMakespanHours = segments.reduce((max, s) => Math.max(max, s.endHour), 0);

  return {
    algorithm,
    quantum,
    segments,
    metrics,
    steps,
    averageWaitingTime: Number((totalWait / count).toFixed(2)),
    averageTurnaroundTime: Number((totalTurnaround / count).toFixed(2)),
    totalMakespanHours,
  };
}

export function runFCFS(tasks: SchedulableTask[]): SchedulingResult {
  const sorted = [...tasks].sort((a, b) => a.arrivalOrder - b.arrivalOrder || a.id - b.id);
  const segments: GanttSegment[] = [];
  const steps: SchedulingStep[] = [];
  let clock = 0;

  sorted.forEach((task, idx) => {
    const start = clock;
    const end = start + Math.max(1, task.durationHours);
    segments.push({
      taskId: task.id,
      title: task.title,
      priority: task.priority,
      startHour: start,
      endHour: end,
      durationHours: end - start,
    });
    steps.push({
      step: idx + 1,
      clockHour: start,
      selectedTaskId: task.id,
      selectedTitle: task.title,
      reason: `FCFS selected arrival #${task.arrivalOrder} (${end - start}h duration).`,
      readyQueueIds: sorted.slice(idx + 1).map((t) => t.id),
    });
    clock = end;
  });

  return finalizeMetrics(tasks, segments, 'FCFS', steps);
}

export function runSJF(tasks: SchedulableTask[]): SchedulingResult {
  const sorted = [...tasks].sort(
    (a, b) => a.durationHours - b.durationHours || a.arrivalOrder - b.arrivalOrder
  );
  const segments: GanttSegment[] = [];
  const steps: SchedulingStep[] = [];
  let clock = 0;

  sorted.forEach((task, idx) => {
    const start = clock;
    const end = start + Math.max(1, task.durationHours);
    segments.push({
      taskId: task.id,
      title: task.title,
      priority: task.priority,
      startHour: start,
      endHour: end,
      durationHours: end - start,
    });
    steps.push({
      step: idx + 1,
      clockHour: start,
      selectedTaskId: task.id,
      selectedTitle: task.title,
      reason: `SJF selected shortest remaining burst (${end - start}h).`,
      readyQueueIds: sorted.slice(idx + 1).map((t) => t.id),
    });
    clock = end;
  });

  return finalizeMetrics(tasks, segments, 'SJF', steps);
}

export function runPriorityScheduling(tasks: SchedulableTask[]): SchedulingResult {
  const sorted = [...tasks].sort((a, b) => {
    const pa = PRIORITY_WEIGHT[a.priority] ?? 1;
    const pb = PRIORITY_WEIGHT[b.priority] ?? 1;
    if (pa !== pb) return pb - pa;
    return a.arrivalOrder - b.arrivalOrder;
  });

  const segments: GanttSegment[] = [];
  const steps: SchedulingStep[] = [];
  let clock = 0;

  sorted.forEach((task, idx) => {
    const start = clock;
    const end = start + Math.max(1, task.durationHours);
    segments.push({
      taskId: task.id,
      title: task.title,
      priority: task.priority,
      startHour: start,
      endHour: end,
      durationHours: end - start,
    });
    steps.push({
      step: idx + 1,
      clockHour: start,
      selectedTaskId: task.id,
      selectedTitle: task.title,
      reason: `Priority Scheduling picked "${task.priority}" (weight ${PRIORITY_WEIGHT[task.priority] ?? 1}).`,
      readyQueueIds: sorted.slice(idx + 1).map((t) => t.id),
    });
    clock = end;
  });

  return finalizeMetrics(tasks, segments, 'PRIORITY', steps);
}

export function runRoundRobin(tasks: SchedulableTask[], quantum = 4): SchedulingResult {
  const safeQuantum = Math.max(1, quantum);
  const queue = [...tasks]
    .sort((a, b) => a.arrivalOrder - b.arrivalOrder || a.id - b.id)
    .map((task) => ({ ...task, remaining: Math.max(1, task.durationHours) }));

  const segments: GanttSegment[] = [];
  const steps: SchedulingStep[] = [];
  let clock = 0;
  let stepCount = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    const slice = Math.min(safeQuantum, current.remaining);
    const start = clock;
    const end = start + slice;
    current.remaining -= slice;

    segments.push({
      taskId: current.id,
      title: current.title,
      priority: current.priority,
      startHour: start,
      endHour: end,
      durationHours: slice,
    });

    if (current.remaining > 0) {
      queue.push(current);
    }

    stepCount += 1;
    steps.push({
      step: stepCount,
      clockHour: start,
      selectedTaskId: current.id,
      selectedTitle: current.title,
      reason:
        current.remaining > 0
          ? `Allocated ${slice}h quantum; ${current.remaining}h remaining -> re-enqueued at tail.`
          : `Allocated final ${slice}h slice; task completed at hour ${end}.`,
      readyQueueIds: queue.map((q) => q.id),
    });

    clock = end;
  }

  return finalizeMetrics(tasks, segments, 'ROUND_ROBIN', steps, safeQuantum);
}

export function compareAllSchedulers(tasks: SchedulableTask[], quantum = 4): SchedulingResult[] {
  return [
    runFCFS(tasks),
    runSJF(tasks),
    runPriorityScheduling(tasks),
    runRoundRobin(tasks, quantum),
  ];
}
