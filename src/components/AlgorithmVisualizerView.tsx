import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { MaxHeapPriorityQueue, type HeapItem } from '../dsa/priorityQueue.ts';
import { FIFOQueue } from '../dsa/queue.ts';
import { SinglyLinkedList } from '../dsa/linkedList.ts';
import { DirectedTaskGraph } from '../dsa/graph.ts';
import {
  compareAllSchedulers,
  type SchedulableTask,
  type SchedulingAlgorithm,
} from '../dsa/scheduling.ts';

type DsaTab = 'heap' | 'queue' | 'linkedlist' | 'graph' | 'scheduling';

export const AlgorithmVisualizerView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<DsaTab>('heap');

  // --- 1. MAX-HEAP STATE ---
  const [heapInputs, setHeapInputs] = useState<Array<{ id: number; label: string; priority: number }>>([
    { id: 1, label: 'HD-101 Password Reset', priority: 1 },
    { id: 2, label: 'HD-102 VPN Cert', priority: 3 },
    { id: 3, label: 'HD-103 DB Outage', priority: 4 },
    { id: 4, label: 'HD-104 Printer Jam', priority: 2 },
    { id: 5, label: 'HD-105 Triage Monitor', priority: 4 },
  ]);
  const [newHeapLabel, setNewHeapLabel] = useState('');
  const [newHeapPrio, setNewHeapPrio] = useState(3);
  const [heapExtractCount, setHeapExtractCount] = useState(1);

  const heapSim = useMemo(() => {
    const pq = new MaxHeapPriorityQueue<string>([]);
    heapInputs.forEach((item, idx) => {
      pq.insert({
        id: item.id,
        label: item.label,
        priority: item.priority,
        arrivalOrder: idx + 1,
        payload: item.label,
      });
    });
    const extracted: HeapItem<string>[] = [];
    for (let i = 0; i < Math.min(heapExtractCount, heapInputs.length); i++) {
      const pop = pq.extractMax();
      if (pop) extracted.push(pop);
    }
    return { trace: pq.getTrace(), extracted, remaining: pq.toHeapArray() };
  }, [heapInputs, heapExtractCount]);

  // --- 2. FIFO QUEUE STATE ---
  const [queueOps, setQueueOps] = useState<Array<{ op: 'enqueue' | 'dequeue'; label?: string }>>([
    { op: 'enqueue', label: 'Q-001 Alex R.' },
    { op: 'enqueue', label: 'Q-002 Clara M.' },
    { op: 'enqueue', label: 'Q-003 Liam O.' },
    { op: 'dequeue' },
    { op: 'enqueue', label: 'Q-004 Nadia P.' },
  ]);
  const [newQueueName, setNewQueueName] = useState('');

  const queueSim = useMemo(() => {
    const q = new FIFOQueue<{ id: number; label: string }>([]);
    const dequeued: string[] = [];
    queueOps.forEach((action, idx) => {
      if (action.op === 'enqueue' && action.label) {
        q.enqueue({ id: idx + 1, label: action.label });
      } else if (action.op === 'dequeue') {
        const res = q.dequeue();
        if (res) dequeued.push(res.label);
      }
    });
    return { trace: q.getTrace(), dequeued, finalQueue: q.toArray() };
  }, [queueOps]);

  // --- 3. LINKED LIST STATE ---
  const [llOps, setLlOps] = useState<Array<{ op: 'append' | 'prepend' | 'delete'; id: number; label: string }>>([
    { op: 'append', id: 1, label: 'Created' },
    { op: 'append', id: 2, label: 'Assigned' },
    { op: 'append', id: 3, label: 'In Progress' },
    { op: 'prepend', id: 4, label: 'Audit Header' },
    { op: 'delete', id: 2, label: 'Assigned' },
  ]);
  const [newNodeLabel, setNewNodeLabel] = useState('');

  const llSim = useMemo(() => {
    const list = new SinglyLinkedList<{ id: number; label: string }>();
    for (const action of llOps) {
      if (action.op === 'append') list.append({ id: action.id, label: action.label });
      else if (action.op === 'prepend') list.prepend({ id: action.id, label: action.label });
      else if (action.op === 'delete') list.deleteById(action.id);
    }
    list.traverseWithTrace();
    return { trace: list.getTrace(), nodes: list.toArray() };
  }, [llOps]);

  // --- 4. GRAPH TOPOLOGICAL SORT & CYCLE DETECTION ---
  const [includeCycleEdge, setIncludeCycleEdge] = useState(false);

  const graphSim = useMemo(() => {
    const nodes = [
      { id: 1, title: 'T1: Schema Design' },
      { id: 2, title: 'T2: Auth API' },
      { id: 3, title: 'T3: Queue Engine' },
      { id: 4, title: 'T4: UI Integration' },
      { id: 5, title: 'T5: Load Testing' },
    ];
    const edges = [
      { from: 1, to: 2 },
      { from: 1, to: 3 },
      { from: 2, to: 4 },
      { from: 3, to: 4 },
      { from: 4, to: 5 },
    ];
    if (includeCycleEdge) {
      edges.push({ from: 5, to: 2 }); // Creates cycle T2 -> T4 -> T5 -> T2
    }
    const graph = new DirectedTaskGraph(nodes, edges);
    const topo = graph.topologicalSort();
    return { nodes, edges, topo };
  }, [includeCycleEdge]);

  // --- 5. SCHEDULING ALGORITHMS ---
  const [schedTasks, setSchedTasks] = useState<SchedulableTask[]>([
    { id: 1, title: 'DB Schema', durationHours: 6, priority: 'High', arrivalOrder: 1 },
    { id: 2, title: 'API Auth', durationHours: 3, priority: 'Critical', arrivalOrder: 2 },
    { id: 3, title: 'Queue UI', durationHours: 8, priority: 'Medium', arrivalOrder: 3 },
    { id: 4, title: 'Docs', durationHours: 2, priority: 'Low', arrivalOrder: 4 },
  ]);
  const [schedAlgo, setSchedAlgo] = useState<SchedulingAlgorithm>('SJF');
  const [schedQuantum, setSchedQuantum] = useState(3);

  const schedComparisons = useMemo(() => compareAllSchedulers(schedTasks, schedQuantum), [schedTasks, schedQuantum]);
  const activeSched = useMemo(
    () => schedComparisons.find((c) => c.algorithm === schedAlgo) ?? schedComparisons[0],
    [schedComparisons, schedAlgo]
  );

  // --- SHARED STEPPER PLAYBACK ---
  const totalSteps =
    activeTab === 'heap'
      ? heapSim.trace.length
      : activeTab === 'queue'
      ? queueSim.trace.length
      : activeTab === 'linkedlist'
      ? llSim.trace.length
      : activeTab === 'graph'
      ? graphSim.topo.steps.length
      : activeSched.steps.length;

  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setStepIdx(Math.max(0, totalSteps - 1));
    setPlaying(false);
  }, [activeTab, totalSteps]);

  useEffect(() => {
    if (!playing) return;
    if (stepIdx >= totalSteps - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStepIdx((prev) => prev + 1), 850);
    return () => window.clearTimeout(timer);
  }, [playing, stepIdx, totalSteps]);

  const safeStepIdx = Math.min(stepIdx, Math.max(0, totalSteps - 1));

  const metadata: Record<
    DsaTab,
    { title: string; complexity: string; explanation: string; appUsage: string }
  > = {
    heap: {
      title: 'Binary Max-Heap Priority Queue',
      complexity: 'Insert: O(log n) · ExtractMax: O(log n) · Peek: O(1)',
      explanation:
        'A complete binary tree stored in an array where every parent node has priority >= its children. New elements bubble up via siftUp, and removing the highest-priority root swaps in the last leaf and restores order via siftDown.',
      appUsage: 'Powers Helpdesk Ticket Priority Processing and Clinic Emergency Patient Triage.',
    },
    queue: {
      title: 'FIFO Queue (First-In, First-Out)',
      complexity: 'Enqueue: O(1) · Dequeue: O(1) · Peek: O(1)',
      explanation:
        'Elements enter at the rear and exit strictly from the front in arrival sequence, guaranteeing fairness without starvation.',
      appUsage: 'Powers Clinic Regular Appointment FCFS Waiting Queue and Kahn’s BFS ready queue.',
    },
    linkedlist: {
      title: 'Singly Linked List',
      complexity: 'Append/Prepend: O(1) · Traverse/Delete: O(n)',
      explanation:
        'Dynamic chain of nodes where each node stores payload data and a pointer reference to the next node, terminating in NULL.',
      appUsage: 'Maintains Ticket Audit History chains, Project Task sequence links, and Clinic Visit records.',
    },
    graph: {
      title: 'Directed Graph · Topological Sort & Cycle Detection',
      complexity: 'Kahn’s BFS & 3-Color DFS: O(V + E)',
      explanation:
        'Tasks are vertices and dependencies are directed edges. 3-color DFS detects back-edges (circular dependencies), while Kahn’s algorithm repeatedly dequeues 0-in-degree vertices to yield a valid execution order.',
      appUsage: 'Enforces acyclic Project Task Dependencies and determines valid execution order.',
    },
    scheduling: {
      title: 'CPU / Project Task Scheduling Algorithms',
      complexity: 'FCFS / RR: O(n) · SJF / Priority: O(n log n)',
      explanation:
        'FCFS executes by arrival; SJF minimizes average waiting time by picking shortest burst first; Priority runs critical tasks first; Round Robin gives each task an equal time quantum in circular turns.',
      appUsage: 'Powers Project Task Scheduler Gantt Timelines and Reports benchmark comparisons.',
    },
  };

  return (
    <div className="space-y-6">
      {/* Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'heap', label: 'Max-Heap Priority Queue' },
            { id: 'queue', label: 'FIFO Queue' },
            { id: 'linkedlist', label: 'Linked List' },
            { id: 'graph', label: 'Graph & Topo Sort' },
            { id: 'scheduling', label: 'Scheduling (FCFS/SJF/Priority/RR)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as DsaTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Step-by-Step Playback Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx(0);
            }}
            className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50"
            title="Reset to Step 1"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.max(0, s - 1));
            }}
            disabled={safeStepIdx <= 0}
            className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Previous Step"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (safeStepIdx >= totalSteps - 1) setStepIdx(0);
              setPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-blue-800 whitespace-nowrap"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? 'Pause' : 'Play Steps'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.min(totalSteps - 1, s + 1));
            }}
            disabled={safeStepIdx >= totalSteps - 1}
            className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Next Step"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600 ml-1">
            Step {totalSteps > 0 ? safeStepIdx + 1 : 0}/{totalSteps}
          </span>
        </div>
      </div>

      {/* Explanation Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900">{metadata[activeTab].title}</h2>
            <span className="text-xs font-mono text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
              {metadata[activeTab].complexity}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{metadata[activeTab].explanation}</p>
        </div>
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4">
          <div className="text-xs font-semibold text-slate-500">System Application</div>
          <p className="text-xs text-slate-700 mt-1 leading-relaxed">{metadata[activeTab].appUsage}</p>
        </div>
      </div>

      {/* --- TAB 1: MAX-HEAP --- */}
      {activeTab === 'heap' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Input & Controls */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">1. Input Data &amp; Operations</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newHeapLabel}
                onChange={(e) => setNewHeapLabel(e.target.value)}
                placeholder="Item label..."
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <select
                value={newHeapPrio}
                onChange={(e) => setNewHeapPrio(Number(e.target.value))}
                className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
              >
                <option value={4}>P4 (Critical)</option>
                <option value={3}>P3 (High)</option>
                <option value={2}>P2 (Medium)</option>
                <option value={1}>P1 (Low)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newHeapLabel.trim()) return;
                  setHeapInputs((prev) => [
                    ...prev,
                    { id: Date.now(), label: newHeapLabel.trim(), priority: newHeapPrio },
                  ]);
                  setNewHeapLabel('');
                }}
                className="px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-xs"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {heapInputs.map((item, i) => (
                <div key={item.id} className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs">
                  <span className="truncate">{i + 1}. {item.label}</span>
                  <span className="font-mono font-semibold text-blue-700">P{item.priority}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-600">ExtractMax Operations:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHeapExtractCount((c) => Math.max(0, c - 1))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded"
                >
                  -
                </button>
                <span className="font-mono text-xs font-semibold">{heapExtractCount}</span>
                <button
                  type="button"
                  onClick={() => setHeapExtractCount((c) => Math.min(heapInputs.length, c + 1))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Step Visualization & Output */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {heapSim.trace[safeStepIdx] && (
              <>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                  <strong className="font-mono uppercase mr-2">[{heapSim.trace[safeStepIdx].operation}]</strong>
                  {heapSim.trace[safeStepIdx].description}
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-600 mb-2">
                    2. Heap Array State at Step {safeStepIdx + 1}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {heapSim.trace[safeStepIdx].heapSnapshot.map((node, idx) => {
                      const isSwapped = heapSim.trace[safeStepIdx].swappedIndices.includes(idx);
                      const isActive = heapSim.trace[safeStepIdx].activeIndices.includes(idx);
                      return (
                        <div
                          key={`${node.id}-${idx}`}
                          className={`px-3 py-2 rounded-lg border text-xs min-w-[110px] ${
                            isSwapped
                              ? 'bg-amber-50 border-amber-500 text-amber-900 font-semibold'
                              : isActive
                              ? 'bg-blue-50 border-blue-500 text-blue-900'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="font-mono text-[10px] text-slate-500">Index [{idx}]</div>
                          <div className="truncate font-medium mt-0.5">{node.label}</div>
                          <div className="font-mono text-blue-700 mt-0.5">Priority: {node.priority}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">3. Output Extracted Order</div>
                <div className="space-y-1 text-xs">
                  {heapSim.extracted.map((e, i) => (
                    <div key={`${e.id}-${i}`} className="font-mono bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded">
                      #{i + 1} Popped: {e.label} (P{e.priority})
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">4. Processing Sequence Log</div>
                <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] font-mono text-slate-600">
                  {heapSim.trace.map((st, idx) => (
                    <div
                      key={st.step}
                      onClick={() => setStepIdx(idx)}
                      className={`cursor-pointer px-2 py-0.5 rounded ${idx === safeStepIdx ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
                    >
                      {st.step}. {st.description}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- TAB 2: FIFO QUEUE --- */}
      {activeTab === 'queue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">1. Queue Operations</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newQueueName}
                onChange={(e) => setNewQueueName(e.target.value)}
                placeholder="Patient e.g. Q-005 Maya"
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newQueueName.trim()) return;
                  setQueueOps((prev) => [...prev, { op: 'enqueue', label: newQueueName.trim() }]);
                  setNewQueueName('');
                }}
                className="px-3 py-1.5 bg-blue-700 text-white text-xs font-medium rounded-lg whitespace-nowrap"
              >
                Enqueue
              </button>
            </div>
            <button
              type="button"
              onClick={() => setQueueOps((prev) => [...prev, { op: 'dequeue' }])}
              className="w-full py-2 px-3 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
            >
              Dequeue Front Patient
            </button>
            <div className="space-y-1 max-h-44 overflow-y-auto text-xs font-mono">
              {queueOps.map((o, i) => (
                <div key={i} className="px-2 py-1 bg-slate-50 border border-slate-200 rounded">
                  {i + 1}. {o.op.toUpperCase()} {o.label ? `(${o.label})` : ''}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {queueSim.trace[safeStepIdx] && (
              <>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                  {queueSim.trace[safeStepIdx].description}
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>FRONT (Dequeue Here)</span>
                    <span>REAR (Enqueue Here)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 p-4 bg-slate-50 border border-slate-200 rounded-lg min-h-[72px]">
                    {queueSim.trace[safeStepIdx].queueSnapshot.length === 0 ? (
                      <span className="text-xs text-slate-400">Queue is empty</span>
                    ) : (
                      queueSim.trace[safeStepIdx].queueSnapshot.map((item, idx) => (
                        <React.Fragment key={`${item.id}-${idx}`}>
                          <div className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium">
                            <span className="font-mono text-[10px] text-slate-400 block">
                              {idx === 0 ? 'FRONT' : `#${idx}`}
                            </span>
                            {item.label}
                          </div>
                          {idx < queueSim.trace[safeStepIdx].queueSnapshot.length - 1 && (
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </React.Fragment>
                      ))
                    )}
                  </div>
                </div>

                <div className="text-xs text-slate-600">
                  <strong>Output Dequeued Order:</strong>{' '}
                  <span className="font-mono">{queueSim.dequeued.join(' -> ') || 'None yet'}</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* --- TAB 3: LINKED LIST --- */}
      {activeTab === 'linkedlist' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">1. Linked List Mutations</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newNodeLabel}
                onChange={(e) => setNewNodeLabel(e.target.value)}
                placeholder="Node action label..."
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newNodeLabel.trim()) return;
                  setLlOps((prev) => [...prev, { op: 'append', id: Date.now(), label: newNodeLabel.trim() }]);
                  setNewNodeLabel('');
                }}
                className="px-3 py-1.5 bg-blue-700 text-white text-xs font-medium rounded-lg"
              >
                Append
              </button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto text-xs font-mono">
              {llOps.map((o, i) => (
                <div key={i} className="px-2 py-1 bg-slate-50 border border-slate-200 rounded">
                  {i + 1}. {o.op}("{o.label}")
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {llSim.trace[safeStepIdx] && (
              <>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                  {llSim.trace[safeStepIdx].description}
                </div>

                <div className="flex flex-wrap items-center gap-2 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="font-mono text-xs font-semibold text-slate-500">HEAD -&gt;</span>
                  {llSim.trace[safeStepIdx].nodes.map((node, idx) => (
                    <React.Fragment key={`${node.id}-${idx}`}>
                      <div
                        className={`px-3 py-2 rounded-lg border text-xs ${
                          llSim.trace[safeStepIdx].activeIndex === idx
                            ? 'bg-blue-600 text-white border-blue-700'
                            : 'bg-white text-slate-900 border-slate-300'
                        }`}
                      >
                        <div className="font-mono text-[10px] opacity-75">Node[{idx}]</div>
                        <div className="font-medium">{node.label}</div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </React.Fragment>
                  ))}
                  <span className="font-mono text-xs text-slate-500">NULL</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* --- TAB 4: GRAPH & TOPOLOGICAL SORT --- */}
      {activeTab === 'graph' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Kahn&apos;s Topological Sort &amp; 3-Color DFS Cycle Detection
              </h3>
              <p className="text-xs text-slate-500">Toggle a circular edge (T5 -&gt; T2) to observe DFS cycle detection.</p>
            </div>
            <button
              type="button"
              onClick={() => setIncludeCycleEdge((c) => !c)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                includeCycleEdge
                  ? 'bg-red-50 border-red-300 text-red-800'
                  : 'bg-slate-900 border-slate-900 text-white'
              }`}
            >
              {includeCycleEdge ? 'Remove Circular Edge (T5 -> T2)' : 'Inject Circular Edge (T5 -> T2)'}
            </button>
          </div>

          {graphSim.topo.steps[safeStepIdx] && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                graphSim.topo.steps[safeStepIdx].action === 'cycle_detected'
                  ? 'bg-red-50 border-red-200 text-red-800 font-semibold'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              {graphSim.topo.steps[safeStepIdx].description}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="text-xs font-semibold text-slate-700">In-Degree Table (Step {safeStepIdx + 1})</div>
              <div className="space-y-2">
                {graphSim.nodes.map((node) => {
                  const deg = graphSim.topo.steps[safeStepIdx]?.inDegrees[node.id] ?? 0;
                  const isActive = graphSim.topo.steps[safeStepIdx]?.activeNodeId === node.id;
                  return (
                    <div
                      key={node.id}
                      className={`flex items-center justify-between px-3 py-2 rounded border text-xs ${
                        isActive ? 'bg-blue-600 text-white border-blue-700' : 'bg-white border-slate-200'
                      }`}
                    >
                      <span className="font-medium">{node.title}</span>
                      <span className="font-mono">in-degree: {deg}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="text-xs font-semibold text-slate-700">Output Topological Sequence</div>
              <div className="flex flex-wrap items-center gap-2">
                {(graphSim.topo.steps[safeStepIdx]?.orderSoFar ?? []).map((id, i) => {
                  const n = graphSim.nodes.find((item) => item.id === id);
                  return (
                    <span key={id} className="px-2.5 py-1 bg-white border border-slate-300 rounded text-xs font-medium">
                      {i + 1}. {n?.title}
                    </span>
                  );
                })}
              </div>
              {graphSim.topo.hasCycle && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700">
                  Cycle Detected: {graphSim.topo.cycleTitles.join(' -> ')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- TAB 5: SCHEDULING ALGORITHMS --- */}
      {activeTab === 'scheduling' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['FCFS', 'SJF', 'PRIORITY', 'ROUND_ROBIN'] as SchedulingAlgorithm[]).map((algo) => (
                <button
                  key={algo}
                  type="button"
                  onClick={() => setSchedAlgo(algo)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    schedAlgo === algo ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {algo === 'ROUND_ROBIN' ? 'Round Robin' : algo}
                </button>
              ))}
            </div>

            {schedAlgo === 'ROUND_ROBIN' && (
              <div className="flex items-center gap-2 text-xs">
                <span>Quantum:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={schedQuantum}
                  onChange={(e) => setSchedQuantum(Math.max(1, Number(e.target.value) || 2))}
                  className="w-14 px-2 py-1 border border-slate-300 rounded font-mono text-center"
                />
                <span>h</span>
              </div>
            )}
          </div>

          {/* Editable Burst Tasks */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {schedTasks.map((t, idx) => (
              <div key={t.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                <div className="font-semibold text-slate-900">{t.title}</div>
                <div className="text-slate-500">Priority: {t.priority}</div>
                <div className="flex items-center justify-between">
                  <span>Burst (h):</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={t.durationHours}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                      setSchedTasks((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, durationHours: val } : item))
                      );
                    }}
                    className="w-14 px-1.5 py-0.5 border border-slate-300 rounded font-mono text-right bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          {activeSched.steps[safeStepIdx] && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
              Clock {activeSched.steps[safeStepIdx].clockHour}h: {activeSched.steps[safeStepIdx].reason}
            </div>
          )}

          {/* Gantt Timeline */}
          <div className="flex w-full h-11 rounded-lg overflow-hidden border border-slate-200">
            {activeSched.segments.map((seg, i) => {
              const pct = (seg.durationHours / Math.max(1, activeSched.totalMakespanHours)) * 100;
              const isSelectedStep = i <= safeStepIdx;
              return (
                <div
                  key={`${seg.taskId}-${i}`}
                  style={{ width: `${pct}%` }}
                  className={`px-2 flex flex-col justify-center border-r border-white/30 transition-opacity ${
                    seg.priority === 'Critical'
                      ? 'bg-red-600 text-white'
                      : seg.priority === 'High'
                      ? 'bg-amber-600 text-white'
                      : seg.priority === 'Medium'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-700 text-white'
                  } ${isSelectedStep ? 'opacity-100' : 'opacity-30'}`}
                >
                  <span className="text-[11px] font-medium truncate">{seg.title}</span>
                  <span className="text-[10px] font-mono">
                    {seg.startHour}–{seg.endHour}h
                  </span>
                </div>
              );
            })}
          </div>

          {/* Metrics Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Task</th>
                  <th className="py-2 text-right">Burst</th>
                  <th className="py-2 text-right">Completion</th>
                  <th className="py-2 text-right">Waiting</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {activeSched.metrics.map((m) => (
                  <tr key={m.taskId}>
                    <td className="py-1.5 font-sans font-medium text-slate-800">{m.title}</td>
                    <td className="py-1.5 text-right">{m.burstTime}h</td>
                    <td className="py-1.5 text-right">{m.completionTime}h</td>
                    <td className="py-1.5 text-right">{m.waitingTime}h</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Algorithm Benchmark</th>
                  <th className="py-2 text-right">Avg Wait</th>
                  <th className="py-2 text-right">Avg Turnaround</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {schedComparisons.map((c) => (
                  <tr key={c.algorithm} className={c.algorithm === schedAlgo ? 'bg-blue-50 font-semibold' : ''}>
                    <td className="py-1.5 font-sans">
                      {c.algorithm === 'ROUND_ROBIN' ? `Round Robin (Q=${c.quantum})` : c.algorithm}
                    </td>
                    <td className="py-1.5 text-right">{c.averageWaitingTime}h</td>
                    <td className="py-1.5 text-right">{c.averageTurnaroundTime}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
