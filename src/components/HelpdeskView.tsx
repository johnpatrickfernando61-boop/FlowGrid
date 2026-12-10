import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Edit3,
  History,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { Ticket, TicketPriority, TicketStatus, User } from '../types/domain.ts';
import type { HeapTraceStep } from '../dsa/priorityQueue.ts';
import { StatusLabel } from './StatusIndicator.tsx';

interface HelpdeskViewProps {
  currentUser: User;
  staffUsers: Array<{ id: number; name: string; role: string }>;
  onDataChanged: () => void;
}

export const HelpdeskView: React.FC<HelpdeskViewProps> = ({
  currentUser,
  staffUsers,
  onDataChanged,
}) => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [heapNext, setHeapNext] = useState<Ticket | null>(null);
  const [heapArray, setHeapArray] = useState<Array<{ id: string | number; label: string; priority: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processTrace, setProcessTrace] = useState<HeapTraceStep[] | null>(null);
  const [processedMessage, setProcessedMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPriority, setFormPriority] = useState<TicketPriority>('Medium');
  const [formStatus, setFormStatus] = useState<TicketStatus>('Open');
  const [formCategory, setFormCategory] = useState('Software');
  const [formAssignee, setFormAssignee] = useState<string>('');
  const [formEstMinutes, setFormEstMinutes] = useState<number>(60);
  const [submitting, setSubmitting] = useState(false);

  const isStaffOrAdmin = currentUser.role === 'admin' || currentUser.role === 'staff';

  const loadTickets = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        tickets: Ticket[];
        heapNext: Ticket | null;
        heapArray: Array<{ id: string | number; label: string; priority: number }>;
      }>('/api/tickets');
      setTickets(res.tickets);
      setHeapNext(res.heapNext);
      setHeapArray(res.heapArray);
      if (selectedTicket) {
        const refreshed = res.tickets.find((t) => t.id === selectedTicket.id) ?? null;
        setSelectedTicket(refreshed);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTickets();
  }, []);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const matchesPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
      const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.ticket_code.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q);
      return matchesPriority && matchesStatus && matchesSearch;
    });
  }, [tickets, priorityFilter, statusFilter, search]);

  const openCreateModal = () => {
    setEditingTicket(null);
    setFormTitle('');
    setFormDesc('');
    setFormPriority('Medium');
    setFormStatus('Open');
    setFormCategory('Software');
    setFormAssignee('');
    setFormEstMinutes(60);
    setShowModal(true);
  };

  const openEditModal = (t: Ticket) => {
    setEditingTicket(t);
    setFormTitle(t.title);
    setFormDesc(t.description);
    setFormPriority(t.priority);
    setFormStatus(t.status);
    setFormCategory(t.category);
    setFormAssignee(t.assigned_to ? String(t.assigned_to) : '');
    setFormEstMinutes(t.estimated_minutes);
    setShowModal(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (editingTicket) {
        await apiRequest(`/api/tickets/${editingTicket.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: formTitle,
            description: formDesc,
            priority: formPriority,
            status: formStatus,
            category: formCategory,
            assigned_to: formAssignee ? Number(formAssignee) : null,
            estimated_minutes: formEstMinutes,
          }),
        });
      } else {
        await apiRequest('/api/tickets', {
          method: 'POST',
          body: JSON.stringify({
            title: formTitle,
            description: formDesc,
            priority: formPriority,
            category: formCategory,
            assigned_to: formAssignee ? Number(formAssignee) : null,
            estimated_minutes: formEstMinutes,
          }),
        });
      }
      setShowModal(false);
      await loadTickets();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTicket = async (id: number) => {
    try {
      await apiRequest(`/api/tickets/${id}`, { method: 'DELETE' });
      if (selectedTicket?.id === id) setSelectedTicket(null);
      await loadTickets();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete ticket.');
    }
  };

  const handleProcessNext = async () => {
    setError(null);
    setProcessedMessage(null);
    try {
      const res = await apiRequest<{ processedTicket: Ticket; heapTrace: HeapTraceStep[] }>(
        '/api/tickets/process-next',
        { method: 'POST' }
      );
      setProcessTrace(res.heapTrace);
      setProcessedMessage(
        `Max-Heap extracted ${res.processedTicket.ticket_code} ("${res.processedTicket.title}") and moved it to In Progress.`
      );
      setSelectedTicket(res.processedTicket);
      await loadTickets();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No open tickets in Priority Queue.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Priority Heap Action Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Layers className="w-4 h-4 text-blue-700" />
            <span>Max-Heap Priority Queue Root (Next Ticket to Process)</span>
          </div>
          {heapNext ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold text-slate-700">{heapNext.ticket_code}</span>
              <span className="text-sm font-semibold text-slate-900">{heapNext.title}</span>
              <StatusLabel value={heapNext.priority} kind="priority" />
              <span className="text-xs text-slate-500">· Est. {heapNext.estimated_minutes}m</span>
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-500">All open tickets have been processed from the Max-Heap.</p>
          )}
          {heapArray.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span className="font-medium text-slate-600">Heap Array:</span>
              {heapArray.slice(0, 5).map((node, i) => (
                <span key={node.id} className="font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                  [{i}] P{node.priority}
                </span>
              ))}
              {heapArray.length > 5 && <span>+{heapArray.length - 5} more</span>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isStaffOrAdmin && (
            <button
              type="button"
              onClick={handleProcessNext}
              disabled={!heapNext}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Zap className="w-4 h-4" />
              <span>Process Next (ExtractMax)</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Ticket</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-red-600 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {processedMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900 space-y-2">
          <div className="flex items-center justify-between gap-2 font-medium">
            <span>{processedMessage}</span>
            <button type="button" onClick={() => setProcessedMessage(null)} className="text-emerald-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          {processTrace && processTrace.length > 0 && (
            <div className="text-xs text-emerald-800 font-mono space-y-1 pt-2 border-t border-emerald-200/80">
              {processTrace.slice(-3).map((s) => (
                <div key={s.step}>
                  Step {s.step} ({s.operation}): {s.description}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Segmented Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by code, title, category..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {['ALL', 'Open', 'In Progress', 'Resolved', 'Closed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: Ticket Table + Linked List History Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={`${selectedTicket ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl overflow-hidden`}>
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading helpdesk tickets...</div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No tickets match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Heap Rank</th>
                    <th className="py-3 px-4">Ticket</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Assignee</th>
                    <th className="py-3 px-4 text-right">Est. Time</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTickets.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTicket(t)}
                      className={`cursor-pointer transition-colors ${
                        selectedTicket?.id === t.id ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600">
                        {t.heap_rank ? `#${t.heap_rank}` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{t.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span className="font-mono">{t.ticket_code}</span>
                          <span>·</span>
                          <span>{t.category}</span>
                          <span>·</span>
                          <span>{t.created_at.slice(0, 10)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel value={t.priority} kind="priority" />
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel value={t.status} />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {t.assigned_to_name ?? <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {t.estimated_minutes}m
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedTicket(t)}
                            title="View Linked List History"
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-slate-100"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {(isStaffOrAdmin || t.submitted_by === currentUser.id) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              title="Edit Ticket"
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {(isStaffOrAdmin || (t.submitted_by === currentUser.id && t.status === 'Open')) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTicket(t.id)}
                              title="Delete Ticket"
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Linked List Ticket History Inspector */}
        {selectedTicket && (
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {selectedTicket.ticket_code} · Submitted by {selectedTicket.submitted_by_name ?? 'User'}
                </div>
                <h3 className="text-base font-semibold text-slate-900 mt-1">{selectedTicket.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">{selectedTicket.description}</p>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 border-y border-slate-100 py-3">
              <StatusLabel value={selectedTicket.priority} kind="priority" />
              <StatusLabel value={selectedTicket.status} />
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                Est. {selectedTicket.estimated_minutes} mins
              </span>
            </div>

            {/* Linked List History Chain */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Ticket History (Singly Linked List)
                </h4>
                <span className="text-xs font-mono text-slate-500">
                  {selectedTicket.history?.length ?? 0} nodes
                </span>
              </div>

              <div className="space-y-2.5">
                {(selectedTicket.history ?? []).map((node, index, arr) => (
                  <div key={node.id}>
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-blue-700">
                          {index === 0 ? 'HEAD -> ' : ''}Node #{node.id}: {node.action}
                        </span>
                        <span className="font-mono text-slate-400">
                          prev: {node.prev_node_id ?? 'NULL'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 mt-1">{node.details}</p>
                      <div className="text-[11px] text-slate-500 mt-1.5">
                        {node.actor_name} · {node.created_at}
                      </div>
                    </div>
                    <div className="flex items-center justify-center py-0.5 text-slate-400 text-xs font-mono">
                      {index < arr.length - 1 ? (
                        <span className="inline-flex items-center gap-1">
                          <ArrowRight className="w-3.5 h-3.5 rotate-90" /> next pointer
                        </span>
                      ) : (
                        <span>next -&gt; NULL</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingTicket ? `Edit ${editingTicket.ticket_code}` : 'Submit Helpdesk Ticket'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Briefly describe the technical issue"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Include error codes, affected device, or steps to reproduce"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TicketPriority)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Critical">Critical (Rank 4)</option>
                    <option value="High">High (Rank 3)</option>
                    <option value="Medium">Medium (Rank 2)</option>
                    <option value="Low">Low (Rank 1)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Infrastructure">Infrastructure</option>
                    <option value="Software">Software</option>
                    <option value="Hardware">Hardware</option>
                    <option value="Access & Auth">Access &amp; Auth</option>
                    <option value="Security">Security</option>
                  </select>
                </div>
              </div>

              {isStaffOrAdmin && (
                <div className="grid grid-cols-3 gap-3">
                  {editingTicket && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as TicketStatus)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </div>
                  )}

                  <div className={editingTicket ? '' : 'col-span-2'}>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Assign Staff</label>
                    <select
                      value={formAssignee}
                      onChange={(e) => setFormAssignee(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Unassigned</option>
                      {staffUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Est. (min)</label>
                    <input
                      type="number"
                      min={10}
                      max={480}
                      value={formEstMinutes}
                      onChange={(e) => setFormEstMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : editingTicket ? 'Save Changes' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
