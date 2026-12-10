import React from 'react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  FileSpreadsheet,
  FolderKanban,
  ListChecks,
  ShieldAlert,
  Stethoscope,
  Users,
} from 'lucide-react';
import type { DashboardSummary, Project, User } from '../types/domain.ts';
import { StatusLabel } from './StatusIndicator.tsx';
import { CsvImportPanel } from './CsvImportPanel.tsx';

interface DashboardViewProps {
  currentUser: User;
  data: DashboardSummary | null;
  projects: Project[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onNavigate: (tab: 'helpdesk' | 'projects' | 'clinic' | 'visualizer' | 'reports' | 'users') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  data,
  projects,
  loading,
  onRefresh,
  onNavigate,
}) => {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  const {
    metrics,
    currentlyServing,
    nextInQueue,
    upcomingDeadlines,
    urgentTicketHeapTop,
    ticketStatusBreakdown,
    priorityDistribution,
    recentActivities,
    csvImportHistory,
    importedRecords,
  } = data;

  const kpis = [
    { label: 'Total Users', value: metrics.totalUsers, icon: Users, accent: 'text-blue-700' },
    { label: 'Total Tasks', value: metrics.totalTasks, icon: ListChecks, accent: 'text-slate-700' },
    { label: 'Total Projects', value: metrics.totalProjects, icon: FolderKanban, accent: 'text-emerald-700' },
    { label: 'Imported Records', value: metrics.totalImportedRecords, icon: FileSpreadsheet, accent: 'text-indigo-700' },
    { label: 'Urgent Tickets', value: metrics.urgentTickets, icon: ShieldAlert, accent: 'text-red-700' },
    { label: "Today's Appointments", value: metrics.todayAppointments, icon: Stethoscope, accent: 'text-amber-700' },
  ];

  const maxPriorityCount = Math.max(1, ...priorityDistribution.map((p) => p.tickets + p.tasks));
  const maxTicketStatus = Math.max(1, ...ticketStatusBreakdown.map((s) => s.count));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-medium">{kpi.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.accent}`} />
              </div>
              <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpi.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Admin CSV Import Section */}
      {currentUser.role === 'admin' && (
        <CsvImportPanel
          history={csvImportHistory}
          records={importedRecords}
          projects={projects}
          onImportSuccess={onRefresh}
        />
      )}

      {/* Recent Activities + Real-Time Clinic Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Activities */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Recent Activities</h2>
                <p className="text-xs text-slate-500">Live audit log recorded from system operations</p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {recentActivities.length} events
            </span>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No activities logged yet. Actions across modules appear here automatically.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {recentActivities.map((act) => (
                <div key={act.id} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900">
                      {act.action} <span className="text-xs font-normal text-slate-500">· {act.module}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 truncate">{act.details}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-medium text-slate-700">{act.actor_name}</div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">{act.created_at}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Real-Time Clinic Queue Status */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Real-Time Clinic Queue</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Emergency Max-Heap &amp; Regular FIFO Queue
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('clinic')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                <span>Open Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">Currently Serving</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {currentlyServing ? (
                      <>
                        <span className="font-mono text-blue-700 mr-2">{currentlyServing.queue_number}</span>
                        {currentlyServing.patient_name}
                      </>
                    ) : (
                      <span className="text-slate-400 font-normal">No active consultation</span>
                    )}
                  </div>
                </div>
                {currentlyServing && <StatusLabel value={currentlyServing.status} />}
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">Next in Queue</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {nextInQueue ? (
                      <>
                        <span className="font-mono text-slate-800 mr-2">{nextInQueue.queue_number}</span>
                        {nextInQueue.patient_name}
                      </>
                    ) : (
                      <span className="text-slate-400 font-normal">Queue empty</span>
                    )}
                  </div>
                </div>
                {nextInQueue && <StatusLabel value={nextInQueue.priority_level} kind="priority" />}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-2 flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>Waiting Patients: <strong className="text-slate-900 font-mono">{metrics.waitingPatients}</strong></span>
            <span>Emergency Priority: <strong className="text-red-700 font-mono">{metrics.emergencyWaiting}</strong></span>
          </div>
        </div>
      </div>

      {/* Urgent Tickets & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Urgent &amp; High-Priority Tickets</h2>
              <p className="text-xs text-slate-500 mt-0.5">Ordered by Binary Max-Heap Priority Queue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('helpdesk')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              <span>Manage Tickets</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {urgentTicketHeapTop.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No urgent or open high-priority tickets in the queue.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Subject</th>
                    <th className="py-2 pr-3">Priority</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Est. SLA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {urgentTicketHeapTop.map((ticket) => (
                    <tr key={ticket.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-600">{ticket.ticket_code}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900 max-w-xs truncate">{ticket.title}</td>
                      <td className="py-2.5 pr-3"><StatusLabel value={ticket.priority} kind="priority" /></td>
                      <td className="py-2.5 pr-3"><StatusLabel value={ticket.status} /></td>
                      <td className="py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">{ticket.estimated_minutes}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Upcoming Project Deadlines</h2>
              <p className="text-xs text-slate-500 mt-0.5">Active tasks sorted by due date</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              <span>Scheduler</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No pending project tasks scheduled yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingDeadlines.map((task) => (
                <div key={task.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{task.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="truncate">{task.project_name}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{task.duration_hours}h</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums ${task.is_overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}`}>
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>{task.deadline}</span>
                    </div>
                    <div className="mt-1"><StatusLabel value={task.priority} kind="priority" /></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Workload & Status Charts */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-900 text-sm">Priority Mix (Tickets vs. Tasks)</span>
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Helpdesk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-800 inline-block" /> Tasks
              </span>
            </span>
          </div>
          {priorityDistribution.map((row) => {
            const total = row.tickets + row.tasks;
            const ticketPct = (row.tickets / maxPriorityCount) * 100;
            const taskPct = (row.tasks / maxPriorityCount) * 100;
            return (
              <div key={row.priority} className="grid grid-cols-12 items-center gap-3 text-xs">
                <div className="col-span-2 font-medium text-slate-700">{row.priority}</div>
                <div className="col-span-8 h-4 bg-slate-100 rounded overflow-hidden flex">
                  <div style={{ width: `${ticketPct}%` }} className="bg-blue-600 h-full" />
                  <div style={{ width: `${taskPct}%` }} className="bg-slate-800 h-full" />
                </div>
                <div className="col-span-2 text-right font-mono tabular-nums text-slate-600">{total}</div>
              </div>
            );
          })}
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="font-semibold text-slate-900 text-sm">Helpdesk Status Breakdown</span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Full Reports
            </button>
          </div>
          <div className="grid grid-cols-4 gap-3 items-end h-28 pt-2">
            {ticketStatusBreakdown.map((item) => {
              const heightPct = item.count === 0 ? 4 : Math.max(10, Math.round((item.count / maxTicketStatus) * 100));
              return (
                <div key={item.label} className="flex flex-col items-center justify-end h-full">
                  <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums mb-1">
                    {item.count}
                  </span>
                  <div className="w-full max-w-[56px] bg-slate-100 rounded-t h-16 flex items-end overflow-hidden">
                    <div style={{ height: `${heightPct}%` }} className="w-full bg-blue-600 rounded-t" />
                  </div>
                  <span className="text-xs text-slate-600 mt-1.5 whitespace-nowrap">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
