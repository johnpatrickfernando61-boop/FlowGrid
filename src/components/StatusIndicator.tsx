import React from 'react';

const PRIORITY_STYLES: Record<string, string> = {
  Critical: 'text-red-700 bg-red-50 border-red-200',
  emergency: 'text-red-700 bg-red-50 border-red-200',
  High: 'text-amber-700 bg-amber-50 border-amber-200',
  Medium: 'text-blue-700 bg-blue-50 border-blue-200',
  Low: 'text-slate-600 bg-slate-100 border-slate-200',
  normal: 'text-slate-600 bg-slate-100 border-slate-200',
};

const STATUS_STYLES: Record<string, string> = {
  Open: 'text-blue-700 bg-blue-50 border-blue-200',
  Pending: 'text-slate-700 bg-slate-100 border-slate-200',
  Waiting: 'text-slate-700 bg-slate-100 border-slate-200',
  'In Progress': 'text-amber-700 bg-amber-50 border-amber-200',
  Called: 'text-amber-700 bg-amber-50 border-amber-200',
  'In Consultation': 'text-blue-700 bg-blue-50 border-blue-200',
  Resolved: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Completed: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Closed: 'text-slate-600 bg-slate-100 border-slate-200',
  Cancelled: 'text-red-700 bg-red-50 border-red-200',
  Active: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  'On Hold': 'text-amber-700 bg-amber-50 border-amber-200',
};

export const StatusLabel: React.FC<{ value: string; kind?: 'priority' | 'status' }> = ({
  value,
  kind = 'status',
}) => {
  const map = kind === 'priority' ? PRIORITY_STYLES : STATUS_STYLES;
  const style = map[value] ?? 'text-slate-700 bg-slate-100 border-slate-200';
  const display = value === 'emergency' ? 'Emergency' : value === 'normal' ? 'Regular' : value;

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${style}`}
    >
      {display}
    </span>
  );
};
