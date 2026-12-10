import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  FolderPlus,
  GitBranch,
  ListOrdered,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { Project, ProjectTask, TaskDependency, TaskStatus, TicketPriority, User } from '../types/domain.ts';
import type { TopologicalSortResult } from '../dsa/graph.ts';
import type { SchedulingAlgorithm, SchedulingResult } from '../dsa/scheduling.ts';
import { StatusLabel } from './StatusIndicator.tsx';

interface ProjectSchedulerViewProps {
  currentUser: User;
  staffUsers: Array<{ id: number; name: string; role: string }>;
  onDataChanged: () => void;
}

interface ProjectDetailsResponse {
  project: Project;
  tasks: ProjectTask[];
  dependencies: TaskDependency[];
  topologicalSort: TopologicalSortResult;
  schedulingComparisons: SchedulingResult[];
}

export const ProjectSchedulerView: React.FC<ProjectSchedulerViewProps> = ({
  currentUser,
  staffUsers,
  onDataChanged,
}) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [details, setDetails] = useState<ProjectDetailsResponse | null>(null);
  const [subTab, setSubTab] = useState<'tasks' | 'graph' | 'gantt' | 'calendar'>('tasks');
  const [selectedAlgo, setSelectedAlgo] = useState<SchedulingAlgorithm>('SJF');
  const [quantum, setQuantum] = useState<number>(4);

  const [error, setError] = useState<string | null>(null);
  const [cycleAlert, setCycleAlert] = useState<string | null>(null);

  // Modals
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projStart, setProjStart] = useState(new Date().toISOString().slice(0, 10));
  const [projDeadline, setProjDeadline] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TicketPriority>('Medium');
  const [taskHours, setTaskHours] = useState(4);
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskStart, setTaskStart] = useState(new Date().toISOString().slice(0, 10));
  const [taskDeadline, setTaskDeadline] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );

  // Add dependency form
  const [depTaskId, setDepTaskId] = useState<string>('');
  const [depParentId, setDepParentId] = useState<string>('');

  const isStaffOrAdmin = currentUser.role === 'admin' || currentUser.role === 'staff';
  const todayStr = new Date().toISOString().slice(0, 10);

  const loadProjects = async () => {
    try {
      const list = await apiRequest<Project[]>('/api/projects');
      setProjects(list);
      if (list.length > 0 && (!selectedProjectId || !list.some((p) => p.id === selectedProjectId))) {
        setSelectedProjectId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load projects.');
    }
  };

  const loadDetails = async (projectId: number, q = quantum) => {
    try {
      const res = await apiRequest<ProjectDetailsResponse>(
        `/api/projects/${projectId}/details?quantum=${q}`
      );
      setDetails(res);
      if (res.tasks.length >= 2) {
        setDepParentId(String(res.tasks[0].id));
        setDepTaskId(String(res.tasks[1].id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load project details.');
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      void loadDetails(selectedProjectId, quantum);
    }
  }, [selectedProjectId, quantum]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiRequest<Project>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: projName,
          description: projDesc,
          start_date: projStart,
          deadline: projDeadline,
        }),
      });
      setShowProjectModal(false);
      setProjName('');
      setProjDesc('');
      await loadProjects();
      setSelectedProjectId(created.id);
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create project.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setError(null);
    try {
      await apiRequest(`/api/projects/${selectedProjectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle,
          description: taskDesc,
          priority: taskPriority,
          duration_hours: taskHours,
          assigned_to: taskAssignee ? Number(taskAssignee) : null,
          start_date: taskStart,
          deadline: taskDeadline,
        }),
      });
      setShowTaskModal(false);
      setTaskTitle('');
      setTaskDesc('');
      await loadDetails(selectedProjectId);
      await loadProjects();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create task.');
    }
  };

  const handleTaskStatusChange = async (taskId: number, status: TaskStatus) => {
    if (!selectedProjectId) return;
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadDetails(selectedProjectId);
      await loadProjects();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update task status.');
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    if (!selectedProjectId) return;
    try {
      await apiRequest(`/api/tasks/${taskId}`, { method: 'DELETE' });
      await loadDetails(selectedProjectId);
      await loadProjects();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete task.');
    }
  };

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setCycleAlert(null);
    setError(null);
    try {
      await apiRequest(`/api/projects/${selectedProjectId}/dependencies`, {
        method: 'POST',
        body: JSON.stringify({
          task_id: Number(depTaskId),
          depends_on_task_id: Number(depParentId),
        }),
      });
      await loadDetails(selectedProjectId);
    } catch (err) {
      if (err instanceof ApiError && err.data?.cycleTitles) {
        setCycleAlert(err.message);
      } else {
        setError(err instanceof ApiError ? err.message : 'Unable to add dependency.');
      }
    }
  };

  const handleRemoveDependency = async (depId: number) => {
    if (!selectedProjectId) return;
    await apiRequest(`/api/projects/${selectedProjectId}/dependencies/${depId}`, {
      method: 'DELETE',
    });
    await loadDetails(selectedProjectId);
  };

  const activeSchedule = useMemo(() => {
    if (!details) return null;
    return details.schedulingComparisons.find((s) => s.algorithm === selectedAlgo) ?? details.schedulingComparisons[0] ?? null;
  }, [details, selectedAlgo]);

  // SVG DAG Layout coordinates based on topological layers
  const graphLayout = useMemo(() => {
    if (!details) return { nodes: [], edges: [], width: 760, height: 280 };
    const tasks = details.tasks;
    const deps = details.dependencies;

    const layerMap = new Map<number, number>();
    const order = details.topologicalSort.order.length > 0 ? details.topologicalSort.order : tasks.map((t) => t.id);

    for (const id of order) {
      const prereqs = deps.filter((d) => d.task_id === id).map((d) => d.depends_on_task_id);
      const maxParentLayer = prereqs.reduce((max, pid) => Math.max(max, layerMap.get(pid) ?? 0), -1);
      layerMap.set(id, maxParentLayer + 1);
    }

    const byLayer = new Map<number, ProjectTask[]>();
    for (const t of tasks) {
      const l = layerMap.get(t.id) ?? 0;
      const list = byLayer.get(l) ?? [];
      list.push(t);
      byLayer.set(l, list);
    }

    const maxLayer = Math.max(0, ...Array.from(byLayer.keys()));
    const colWidth = 220;
    const width = Math.max(700, (maxLayer + 1) * colWidth + 60);
    const maxRows = Math.max(1, ...Array.from(byLayer.values()).map((arr) => arr.length));
    const height = Math.max(250, maxRows * 92 + 50);

    const posMap = new Map<number, { x: number; y: number }>();
    const nodes = tasks.map((t) => {
      const l = layerMap.get(t.id) ?? 0;
      const layerTasks = byLayer.get(l) ?? [t];
      const idx = layerTasks.findIndex((item) => item.id === t.id);
      const spacing = height / (layerTasks.length + 1);
      const x = 40 + l * colWidth;
      const y = (idx + 1) * spacing;
      posMap.set(t.id, { x, y });
      return { task: t, x, y };
    });

    const edges = deps
      .map((d) => {
        const from = posMap.get(d.depends_on_task_id);
        const to = posMap.get(d.task_id);
        if (!from || !to) return null;
        return { id: d.id, from, to };
      })
      .filter(Boolean) as Array<{ id: number; from: { x: number; y: number }; to: { x: number; y: number } }>;

    return { nodes, edges, width, height };
  }, [details]);

  const calendarDays = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, dateStr: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateStr: iso });
    }
    return {
      monthLabel: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, []);

  const segmentColor = (priority: string) => {
    if (priority === 'Critical') return 'bg-red-600 text-white';
    if (priority === 'High') return 'bg-amber-600 text-white';
    if (priority === 'Medium') return 'bg-blue-600 text-white';
    return 'bg-slate-700 text-white';
  };

  return (
    <div className="space-y-6">
      {/* Project Header Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Active Project</label>
            <select
              value={selectedProjectId ?? ''}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white text-slate-900 min-w-[260px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.completed_count ?? 0}/{p.task_count ?? 0} tasks)
                </option>
              ))}
            </select>
          </div>
          {details && (
            <div className="text-xs text-slate-500 pt-4">
              <span>Timeline: <strong className="font-mono text-slate-700">{details.project.start_date}</strong> to <strong className="font-mono text-slate-700">{details.project.deadline}</strong></span>
              <span className="mx-2">·</span>
              <span>Lead: {details.project.owner_name}</span>
            </div>
          )}
        </div>

        {isStaffOrAdmin && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowProjectModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>New Project</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTaskModal(true)}
              disabled={!selectedProjectId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Task</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {projects.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">No Projects Created Yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create your first project or import tasks via CSV from the Dashboard to build sequential task lists, dependency graphs, and Gantt schedules.
          </p>
          {isStaffOrAdmin && (
            <button
              type="button"
              onClick={() => setShowProjectModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Create First Project</span>
            </button>
          )}
        </div>
      )}

      {/* Module Sub-Navigation */}
      {projects.length > 0 && (
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {[
          { id: 'tasks', label: 'Task List (Linked Sequence)', icon: ListOrdered },
          { id: 'graph', label: 'Dependency Graph & Topo Sort', icon: GitBranch },
          { id: 'gantt', label: 'Scheduling & Gantt Timeline', icon: ArrowRight },
          { id: 'calendar', label: 'Calendar & Deadlines', icon: Calendar },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                subTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        </div>
      )}

      {details && subTab === 'tasks' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div className="text-xs text-slate-600">
              Sequential Linked List Chain:{' '}
              <span className="font-mono text-slate-800">
                {details.tasks.map((t) => `#${t.id}`).join(' -> ') || 'Empty'} -&gt; NULL
              </span>
            </div>
            <div className="text-xs text-slate-500">
              Overdue tasks highlighted automatically against <span className="font-mono">{todayStr}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Seq</th>
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4 text-right">Burst</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Next Ptr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {details.tasks.map((t) => {
                  const isOverdue = t.status !== 'Completed' && t.deadline < todayStr;
                  const canUpdate = isStaffOrAdmin || t.assigned_to === currentUser.id;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        Node {t.seq_order}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{t.title}</div>
                        <div className="text-xs text-slate-500">{t.description}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {t.assigned_to_name ?? 'Unassigned'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel value={t.priority} kind="priority" />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {t.duration_hours}h
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums">
                        <span className={isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                          {t.deadline} {isOverdue ? '(Overdue)' : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {canUpdate ? (
                          <select
                            value={t.status}
                            onChange={(e) => handleTaskStatusChange(t.id, e.target.value as TaskStatus)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        ) : (
                          <StatusLabel value={t.status} />
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-500">
                        <div className="inline-flex items-center gap-2">
                          <span>{t.next_task_id ? `-> #${t.next_task_id}` : 'NULL'}</span>
                          {isStaffOrAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="text-slate-400 hover:text-red-700"
                              title="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {details && subTab === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* DAG Canvas */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Directed Task Dependency Graph (DAG)</h3>
                <p className="text-xs text-slate-500">Edges represent Prerequisite -&gt; Dependent execution constraints</p>
              </div>
              <span className="text-xs font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                {details.topologicalSort.hasCycle ? 'Cycle Detected' : 'Acyclic (Valid DAG)'}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-lg bg-slate-50/50 p-3">
              <svg width={graphLayout.width} height={graphLayout.height} className="block">
                <defs>
                  <marker id="arrow-dag" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                    <path d="M0,0 L0,6 L8,3 z" fill="#475569" />
                  </marker>
                </defs>
                {graphLayout.edges.map((edge) => (
                  <line
                    key={edge.id}
                    x1={edge.from.x + 150}
                    y1={edge.from.y}
                    x2={edge.to.x - 4}
                    y2={edge.to.y}
                    stroke="#64748b"
                    strokeWidth="1.75"
                    markerEnd="url(#arrow-dag)"
                  />
                ))}
                {graphLayout.nodes.map(({ task, x, y }) => (
                  <g key={task.id} transform={`translate(${x}, ${y - 24})`}>
                    <rect
                      width="150"
                      height="48"
                      rx="8"
                      fill="#ffffff"
                      stroke={task.status === 'Completed' ? '#16a34a' : '#cbd5e1'}
                      strokeWidth="1.5"
                    />
                    <text x="10" y="19" fontSize="11" fontWeight="600" fill="#0f172a">
                      {task.title.length > 19 ? `${task.title.slice(0, 18)}…` : task.title}
                    </text>
                    <text x="10" y="36" fontSize="10" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                      #{task.id} · {task.duration_hours}h · {task.status}
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            {/* Kahn's Topological Execution Order */}
            <div className="pt-2">
              <h4 className="text-xs font-semibold text-slate-700 mb-2">
                Kahn&apos;s Topological Sort Execution Order
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                {details.topologicalSort.orderedNodes.map((node, i, arr) => (
                  <React.Fragment key={node.id}>
                    <div className="px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-800">
                      <span className="font-mono text-blue-700 mr-1.5">{i + 1}.</span>
                      {node.title}
                    </div>
                    {i < arr.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-slate-400" />}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          {/* Dependency Controls & Circular Dependency Detector */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Manage Dependencies</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Server runs 3-color DFS Cycle Detection before committing any edge.
              </p>
            </div>

            {cycleAlert && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <div>
                  <div className="font-semibold">Circular Dependency Blocked</div>
                  <div className="mt-0.5">{cycleAlert}</div>
                </div>
              </div>
            )}

            {isStaffOrAdmin && details.tasks.length >= 2 && (
              <form onSubmit={handleAddDependency} className="space-y-3 pb-4 border-b border-slate-100">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dependent Task</label>
                  <select
                    value={depTaskId}
                    onChange={(e) => setDepTaskId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {details.tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        #{t.id} {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Must Wait For (Prerequisite)</label>
                  <select
                    value={depParentId}
                    onChange={(e) => setDepParentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {details.tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        #{t.id} {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 px-3 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  Validate &amp; Add Edge
                </button>
              </form>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Active Dependency Edges ({details.dependencies.length})</div>
              {details.dependencies.length === 0 ? (
                <div className="text-xs text-slate-400">No dependencies defined yet.</div>
              ) : (
                details.dependencies.map((d) => {
                  const parent = details.tasks.find((t) => t.id === d.depends_on_task_id);
                  const child = details.tasks.find((t) => t.id === d.task_id);
                  return (
                    <div key={d.id} className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <span className="truncate">
                        {parent?.title ?? `#${d.depends_on_task_id}`} <span className="text-slate-400">-&gt;</span> {child?.title ?? `#${d.task_id}`}
                      </span>
                      {isStaffOrAdmin && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDependency(d.id)}
                          className="text-slate-400 hover:text-red-700 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {details && subTab === 'gantt' && activeSchedule && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Scheduling Algorithm &amp; Gantt Timeline</h3>
                <p className="text-xs text-slate-500">Live execution schedule across project tasks</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['FCFS', 'SJF', 'PRIORITY', 'ROUND_ROBIN'] as SchedulingAlgorithm[]).map((algo) => (
                    <button
                      key={algo}
                      type="button"
                      onClick={() => setSelectedAlgo(algo)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        selectedAlgo === algo ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {algo === 'ROUND_ROBIN' ? 'Round Robin' : algo}
                    </button>
                  ))}
                </div>

                {selectedAlgo === 'ROUND_ROBIN' && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-600">Quantum:</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={quantum}
                      onChange={(e) => setQuantum(Math.max(1, Math.min(12, Number(e.target.value) || 2)))}
                      className="w-14 px-2 py-1 border border-slate-300 rounded font-mono text-center"
                    />
                    <span className="text-slate-500">h</span>
                  </div>
                )}
              </div>
            </div>

            {/* Gantt Visual Strip */}
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-3">
              <div className="flex w-full h-11 rounded-lg overflow-hidden border border-slate-200 bg-white">
                {activeSchedule.segments.map((seg, i) => {
                  const widthPct = (seg.durationHours / Math.max(1, activeSchedule.totalMakespanHours)) * 100;
                  return (
                    <div
                      key={`${seg.taskId}-${i}`}
                      style={{ width: `${widthPct}%` }}
                      title={`${seg.title}: ${seg.startHour}h - ${seg.endHour}h (${seg.durationHours}h)`}
                      className={`${segmentColor(seg.priority)} border-r border-white/30 flex flex-col justify-center px-2 overflow-hidden`}
                    >
                      <span className="text-[11px] font-medium truncate">{seg.title}</span>
                      <span className="text-[10px] font-mono opacity-85">
                        {seg.startHour}–{seg.endHour}h
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-4 text-xs pt-2">
                <div>
                  <span className="text-slate-500">Average Waiting Time: </span>
                  <strong className="font-mono text-slate-900 tabular-nums">{activeSchedule.averageWaitingTime}h</strong>
                </div>
                <div>
                  <span className="text-slate-500">Average Turnaround Time: </span>
                  <strong className="font-mono text-slate-900 tabular-nums">{activeSchedule.averageTurnaroundTime}h</strong>
                </div>
                <div>
                  <span className="text-slate-500">Total Makespan: </span>
                  <strong className="font-mono text-slate-900 tabular-nums">{activeSchedule.totalMakespanHours}h</strong>
                </div>
              </div>
            </div>

            {/* Comparison Summary Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2 px-3">Algorithm</th>
                    <th className="py-2 px-3 text-right">Avg Waiting Time</th>
                    <th className="py-2 px-3 text-right">Avg Turnaround Time</th>
                    <th className="py-2 px-3 text-right">Total Makespan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {details.schedulingComparisons.map((comp) => (
                    <tr
                      key={comp.algorithm}
                      onClick={() => setSelectedAlgo(comp.algorithm)}
                      className={`cursor-pointer ${comp.algorithm === selectedAlgo ? 'bg-blue-50/70 font-semibold' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-3">
                        {comp.algorithm === 'ROUND_ROBIN' ? `Round Robin (Q=${comp.quantum}h)` : comp.algorithm}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{comp.averageWaitingTime}h</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{comp.averageTurnaroundTime}h</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{comp.totalMakespanHours}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {details && subTab === 'calendar' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Deadline Calendar · {calendarDays.monthLabel}</h3>
            <span className="text-xs text-slate-500">Tasks mapped by deadline date</span>
          </div>
          <div className="grid grid-cols-7 gap-2 text-xs font-medium text-slate-500 text-center">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {calendarDays.cells.map((cell, idx) => {
              const dueTasks = cell.dateStr
                ? details.tasks.filter((t) => t.deadline === cell.dateStr)
                : [];
              const isToday = cell.dateStr === todayStr;
              return (
                <div
                  key={idx}
                  className={`min-h-[84px] p-2 rounded-lg border ${
                    cell.day
                      ? isToday
                        ? 'border-blue-600 bg-blue-50/30'
                        : 'border-slate-200 bg-white'
                      : 'border-transparent bg-slate-50/40'
                  }`}
                >
                  {cell.day && (
                    <>
                      <div className={`text-xs font-mono mb-1 ${isToday ? 'font-bold text-blue-700' : 'text-slate-600'}`}>
                        {cell.day}
                      </div>
                      <div className="space-y-1">
                        {dueTasks.map((t) => (
                          <div
                            key={t.id}
                            className={`text-[11px] px-1.5 py-0.5 rounded truncate ${
                              t.status === 'Completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : t.deadline < todayStr
                                ? 'bg-red-50 text-red-700 font-medium'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                            title={t.title}
                          >
                            {t.title}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      {showProjectModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Create New Project</h3>
              <button type="button" onClick={() => setShowProjectModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  required
                  rows={2}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start Date</label>
                  <input type="date" required value={projStart} onChange={(e) => setProjStart(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Deadline</label>
                  <input type="date" required value={projDeadline} onChange={(e) => setProjDeadline(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowProjectModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg hover:bg-blue-800">Create Project</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Task Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Add Project Task</h3>
              <button type="button" onClick={() => setShowTaskModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
                  <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as TicketPriority)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Burst (Hours)</label>
                  <input type="number" min={1} max={100} value={taskHours} onChange={(e) => setTaskHours(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Assignee</label>
                  <select value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="">Unassigned</option>
                    {staffUsers.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start Date</label>
                  <input type="date" required value={taskStart} onChange={(e) => setTaskStart(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Deadline</label>
                  <input type="date" required value={taskDeadline} onChange={(e) => setTaskDeadline(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTaskModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg hover:bg-blue-800">Add Task</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
