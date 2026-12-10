import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  CalendarPlus,
  Stethoscope,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { Appointment, AppointmentPriority, AppointmentStatus, Patient, User } from '../types/domain.ts';
import { StatusLabel } from './StatusIndicator.tsx';

interface ClinicQueueViewProps {
  currentUser: User;
  onDataChanged: () => void;
}

interface ClinicResponse {
  appointments: Appointment[];
  currentlyServing: Appointment | null;
  nextInQueue: Appointment | null;
  emergencyQueue: Appointment[];
  regularQueue: Appointment[];
  linkedQueueChain: Array<{
    id: number;
    queue_number: string;
    patient_name: string;
    priority_level: string;
    status: string;
  }>;
}

export const ClinicQueueView: React.FC<ClinicQueueViewProps> = ({ currentUser, onDataChanged }) => {
  const [data, setData] = useState<ClinicResponse | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [callBanner, setCallBanner] = useState<string | null>(null);

  const [showPatientModal, setShowPatientModal] = useState(false);
  const [patName, setPatName] = useState('');
  const [patAge, setPatAge] = useState(30);
  const [patContact, setPatContact] = useState('');
  const [patBlood, setPatBlood] = useState('O+');

  const [showApptModal, setShowApptModal] = useState(false);
  const [apptPatientId, setApptPatientId] = useState('');
  const [apptDoctor, setApptDoctor] = useState('Dr. Sofia Alvarez');
  const [apptDept, setApptDept] = useState('General Medicine');
  const [apptDate, setApptDate] = useState(new Date().toISOString().slice(0, 10));
  const [apptTime, setApptTime] = useState('10:30');
  const [apptPriority, setApptPriority] = useState<AppointmentPriority>('normal');
  const [apptSymptoms, setApptSymptoms] = useState('');

  const isStaffOrAdmin = currentUser.role === 'admin' || currentUser.role === 'staff';

  const loadClinicData = async () => {
    setLoading(true);
    try {
      const [clinicRes, patientRes] = await Promise.all([
        apiRequest<ClinicResponse>('/api/appointments'),
        apiRequest<Patient[]>('/api/patients'),
      ]);
      setData(clinicRes);
      setPatients(patientRes);
      if (patientRes.length > 0 && !apptPatientId) {
        setApptPatientId(String(patientRes[0].id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load clinic queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadClinicData();
  }, []);

  const handleCallNext = async () => {
    setError(null);
    setCallBanner(null);
    try {
      const res = await apiRequest<{ calledAppointment: Appointment; algorithmUsed: string }>(
        '/api/appointments/call-next',
        { method: 'POST' }
      );
      setCallBanner(
        `Called ${res.calledAppointment.queue_number} (${res.calledAppointment.patient_name}) via ${res.algorithmUsed}.`
      );
      await loadClinicData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Queue is empty.');
    }
  };

  const handleStatusChange = async (id: number, status: AppointmentStatus) => {
    setError(null);
    try {
      await apiRequest(`/api/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadClinicData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update status.');
    }
  };

  const handleRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiRequest<Patient>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          full_name: patName,
          age: patAge,
          contact: patContact,
          blood_type: patBlood,
        }),
      });
      setShowPatientModal(false);
      setPatName('');
      setPatContact('');
      await loadClinicData();
      setApptPatientId(String(created.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register patient.');
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: apptPatientId ? Number(apptPatientId) : undefined,
          doctor_name: apptDoctor,
          department: apptDept,
          appointment_date: apptDate,
          appointment_time: apptTime,
          priority_level: apptPriority,
          symptoms: apptSymptoms,
        }),
      });
      setShowApptModal(false);
      setApptSymptoms('');
      await loadClinicData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to book appointment.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Dual-Queue Serving Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Currently Serving</div>
          {data?.currentlyServing ? (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xl font-bold font-mono text-blue-700">
                  {data.currentlyServing.queue_number}
                </span>
                <StatusLabel value={data.currentlyServing.status} />
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-1">
                {data.currentlyServing.patient_name}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {data.currentlyServing.doctor_name} · {data.currentlyServing.department}
              </div>
            </div>
          ) : (
            <div className="mt-3 text-sm text-slate-400">No patient currently in consultation.</div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Next to Call ({data?.emergencyQueue.length ? 'Emergency Priority Queue' : 'Regular FCFS Queue'})
          </div>
          {data?.nextInQueue ? (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xl font-bold font-mono text-slate-900">
                  {data.nextInQueue.queue_number}
                </span>
                <StatusLabel value={data.nextInQueue.priority_level} kind="priority" />
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-1">
                {data.nextInQueue.patient_name}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Est. wait: {data.nextInQueue.estimated_wait_minutes} min · {data.nextInQueue.appointment_time}
              </div>
            </div>
          ) : (
            <div className="mt-3 text-sm text-slate-400">Waiting queue is empty.</div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>Emergency Heap: <strong className="font-mono text-red-700">{data?.emergencyQueue.length ?? 0}</strong></span>
            <span>Regular FIFO: <strong className="font-mono text-slate-900">{data?.regularQueue.length ?? 0}</strong></span>
          </div>

          <div className="flex flex-wrap gap-2">
            {isStaffOrAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleCallNext}
                  disabled={!data?.nextInQueue}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Call Next Patient</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPatientModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register Patient</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowApptModal(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Book Appointment</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {callBanner && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-900 flex items-center justify-between">
          <span className="font-medium">{callBanner}</span>
          <button type="button" onClick={() => setCallBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Linked List Patient Queue Sequence */}
      {data && data.linkedQueueChain.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-600 mb-2.5 flex items-center gap-1.5">
            <Stethoscope className="w-3.5 h-3.5 text-blue-700" />
            <span>Patient Queue Record Chain (Singly Linked List)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.linkedQueueChain.map((node, i, arr) => (
              <React.Fragment key={node.id}>
                <div
                  className={`px-2.5 py-1 rounded border text-xs font-mono ${
                    node.priority_level === 'emergency'
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {node.queue_number} · {node.status}
                </div>
                {i < arr.length - 1 && <ArrowRight className="w-3 h-3 text-slate-400" />}
              </React.Fragment>
            ))}
            <span className="text-xs font-mono text-slate-400">-&gt; NULL</span>
          </div>
        </div>
      )}

      {/* Appointments Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading clinic appointments...</div>
        ) : !data || data.appointments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No appointments scheduled.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Queue #</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Doctor &amp; Dept</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Triage</th>
                  <th className="py-3 px-4 text-right">Est. Wait</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.appointments.map((appt) => {
                  const canCancelOwn =
                    currentUser.role === 'user' &&
                    appt.booked_by_user_id === currentUser.id &&
                    appt.status === 'Waiting';
                  return (
                    <tr key={appt.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-slate-900">
                        {appt.queue_number}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{appt.patient_name}</div>
                        <div className="text-xs text-slate-500 truncate max-w-xs">{appt.symptoms}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="font-medium text-slate-800">{appt.doctor_name}</div>
                        <div>{appt.department}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600">
                        {appt.appointment_date} · {appt.appointment_time}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel value={appt.priority_level} kind="priority" />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {appt.status === 'Waiting' ? `${appt.estimated_wait_minutes} min` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        {isStaffOrAdmin ? (
                          <select
                            value={appt.status}
                            onChange={(e) => handleStatusChange(appt.id, e.target.value as AppointmentStatus)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="Waiting">Waiting</option>
                            <option value="Called">Called</option>
                            <option value="In Consultation">In Consultation</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        ) : canCancelOwn ? (
                          <div className="flex items-center gap-2">
                            <StatusLabel value={appt.status} />
                            <button
                              type="button"
                              onClick={() => handleStatusChange(appt.id, 'Cancelled')}
                              className="text-xs text-red-700 hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <StatusLabel value={appt.status} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register Patient Modal */}
      {showPatientModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Register Patient</h3>
              <button type="button" onClick={() => setShowPatientModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleRegisterPatient} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input type="text" required minLength={2} value={patName} onChange={(e) => setPatName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Age</label>
                  <input type="number" required min={0} max={120} value={patAge} onChange={(e) => setPatAge(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Blood Type</label>
                  <select value={patBlood} onChange={(e) => setPatBlood(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Contact Number / Email</label>
                <input type="text" required value={patContact} onChange={(e) => setPatContact(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPatientModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg hover:bg-blue-800">Register</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Book Appointment Modal */}
      {showApptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Book Clinic Appointment</h3>
              <button type="button" onClick={() => setShowApptModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleBookAppointment} className="space-y-3">
              {isStaffOrAdmin && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Patient</label>
                  <select value={apptPatientId} onChange={(e) => setApptPatientId(e.target.value)} required className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Physician</label>
                  <select value={apptDoctor} onChange={(e) => setApptDoctor(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="Dr. Sofia Alvarez">Dr. Sofia Alvarez</option>
                    <option value="Dr. Kenji Sato">Dr. Kenji Sato</option>
                    <option value="Dr. Priya Nair">Dr. Priya Nair</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
                  <select value={apptDept} onChange={(e) => setApptDept(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="General Medicine">General Medicine</option>
                    <option value="Emergency Triage">Emergency Triage</option>
                    <option value="Orthopedics">Orthopedics</option>
                    <option value="Cardiology">Cardiology</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                  <input type="date" required value={apptDate} onChange={(e) => setApptDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Time</label>
                  <input type="time" required value={apptTime} onChange={(e) => setApptTime(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
                  <select value={apptPriority} onChange={(e) => setApptPriority(e.target.value as AppointmentPriority)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="normal">Regular (FCFS)</option>
                    <option value="emergency">Emergency (Heap)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Symptoms / Reason for Visit</label>
                <textarea required minLength={3} rows={2} value={apptSymptoms} onChange={(e) => setApptSymptoms(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowApptModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg hover:bg-blue-800">Confirm Booking</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
