import React, { useEffect, useState } from 'react';
import { Download, FileCode2 } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api.ts';

interface ReportsPayload {
  ticketReport: {
    total: number;
    resolved: number;
    resolutionRate: number;
    avgEstimatedMinutes: number;
    byPriority: Array<{ label: string; count: number }>;
    byStatus: Array<{ label: string; count: number }>;
  };
  taskReport: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    completionRate: number;
    projects: Array<{
      id: number;
      name: string;
      deadline: string;
      total_tasks: number;
      completed_tasks: number;
      total_hours: number;
    }>;
  };
  clinicReport: {
    totalAppointments: number;
    completed: number;
    emergencyCases: number;
    regularCases: number;
    cancelled: number;
    avgWaitMinutes: number;
  };
  schedulerBenchmark: Array<{
    algorithm: string;
    averageWaitingTime: number;
    averageTurnaroundTime: number;
    totalMakespanHours: number;
  }>;
}

export const ReportsView: React.FC = () => {
  const [report, setReport] = useState<ReportsPayload | null>(null);
  const [schemaDialect, setSchemaDialect] = useState<'mysql' | 'sqlite'>('mysql');
  const [schemaContent, setSchemaContent] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<ReportsPayload>('/api/reports')
      .then(setReport)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load reports.'));
  }, []);

  useEffect(() => {
    apiRequest<{ filename: string; content: string }>(`/api/docs/schema/${schemaDialect}`)
      .then((res) => setSchemaContent(res.content))
      .catch(() => setSchemaContent(''));
  }, [schemaDialect]);

  const handleDownloadSql = () => {
    if (!schemaContent) return;
    const blob = new Blob([schemaContent], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = schemaDialect === 'mysql' ? 'flowgrid_schema_mysql.sql' : 'flowgrid_schema_sqlite.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) {
    return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>;
  }

  if (!report) {
    return <div className="p-8 text-center text-sm text-slate-500">Generating analytical reports...</div>;
  }

  const maxBench = Math.max(1, ...report.schedulerBenchmark.map((b) => b.averageTurnaroundTime));

  return (
    <div className="space-y-6">
      {/* Top 3 Module Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Helpdesk Ticket Report */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Helpdesk Resolution Report</h3>
            <p className="text-xs text-slate-500">Priority Queue &amp; SLA Performance</p>
          </div>
          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-3 tabular-nums">
            <div>
              <div className="text-xs text-slate-500">Total</div>
              <div className="text-xl font-bold font-mono">{report.ticketReport.total}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Resolved</div>
              <div className="text-xl font-bold font-mono text-emerald-700">{report.ticketReport.resolutionRate}%</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Avg SLA</div>
              <div className="text-xl font-bold font-mono">{report.ticketReport.avgEstimatedMinutes}m</div>
            </div>
          </div>
          <div className="space-y-2">
            {report.ticketReport.byPriority.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="text-slate-600">{row.label}</span>
                <span className="font-mono font-semibold tabular-nums">{row.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Project Task Report */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Task Completion Report</h3>
            <p className="text-xs text-slate-500">Project Delivery &amp; Effort</p>
          </div>
          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-3 tabular-nums">
            <div>
              <div className="text-xs text-slate-500">Tasks</div>
              <div className="text-xl font-bold font-mono">{report.taskReport.total}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Done</div>
              <div className="text-xl font-bold font-mono text-emerald-700">{report.taskReport.completionRate}%</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Pending</div>
              <div className="text-xl font-bold font-mono">{report.taskReport.pending}</div>
            </div>
          </div>
          <div className="space-y-2.5">
            {report.taskReport.projects.map((p) => {
              const pct = p.total_tasks ? Math.round((p.completed_tasks / p.total_tasks) * 100) : 0;
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-2">{p.name}</span>
                    <span className="font-mono text-slate-600 tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded overflow-hidden">
                    <div style={{ width: `${pct}%` }} className="h-full bg-blue-600" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clinic Queue Report */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Clinic Queue Statistics</h3>
            <p className="text-xs text-slate-500">Patient Throughput &amp; Triage</p>
          </div>
          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-3 tabular-nums">
            <div>
              <div className="text-xs text-slate-500">Bookings</div>
              <div className="text-xl font-bold font-mono">{report.clinicReport.totalAppointments}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Emergency</div>
              <div className="text-xl font-bold font-mono text-red-700">{report.clinicReport.emergencyCases}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Avg Wait</div>
              <div className="text-xl font-bold font-mono">{report.clinicReport.avgWaitMinutes}m</div>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-slate-600">Completed Consultations</span><span className="font-mono font-semibold">{report.clinicReport.completed}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Regular Queue (FCFS)</span><span className="font-mono font-semibold">{report.clinicReport.regularCases}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Cancelled</span><span className="font-mono font-semibold">{report.clinicReport.cancelled}</span></div>
          </div>
        </div>
      </div>

      {/* Scheduling Algorithm Performance Comparison */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Scheduling Algorithm Performance Comparison</h3>
          <p className="text-xs text-slate-500">Computed across all active project tasks in the database</p>
        </div>

        <div className="space-y-3">
          {report.schedulerBenchmark.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500">
              No project tasks available yet to benchmark scheduling algorithms.
            </div>
          ) : (
            report.schedulerBenchmark.map((row) => (
              <div key={row.algorithm} className="grid grid-cols-12 items-center gap-4 text-xs">
                <div className="col-span-3 sm:col-span-2 font-semibold text-slate-800">
                  {row.algorithm === 'ROUND_ROBIN' ? 'Round Robin' : row.algorithm}
                </div>
                <div className="col-span-6 sm:col-span-7 space-y-1">
                  <div className="flex items-center gap-2">
                    <div
                      style={{ width: `${(row.averageWaitingTime / maxBench) * 100}%` }}
                      className="h-3 bg-blue-600 rounded-r"
                    />
                    <span className="font-mono text-slate-600 tabular-nums">Wait {row.averageWaitingTime}h</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      style={{ width: `${(row.averageTurnaroundTime / maxBench) * 100}%` }}
                      className="h-3 bg-slate-800 rounded-r"
                    />
                    <span className="font-mono text-slate-600 tabular-nums">Turnaround {row.averageTurnaroundTime}h</span>
                  </div>
                </div>
                <div className="col-span-3 text-right font-mono text-slate-500 tabular-nums">
                  Makespan: {row.totalMakespanHours}h
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* SQL Schema & Technical Documentation */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">SQL Database Schema &amp; Deliverables</h3>
              <p className="text-xs text-slate-500">Relational DDL &amp; foreign-key schema for academic submission</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSchemaDialect('mysql')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  schemaDialect === 'mysql' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                MySQL 8.0
              </button>
              <button
                type="button"
                onClick={() => setSchemaDialect('sqlite')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  schemaDialect === 'sqlite' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                SQLite Runtime
              </button>
            </div>
            <button
              type="button"
              onClick={handleDownloadSql}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .sql</span>
            </button>
          </div>
        </div>

        <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-72">
          {schemaContent || 'Loading SQL schema...'}
        </pre>
      </div>
    </div>
  );
};
