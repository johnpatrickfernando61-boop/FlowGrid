export type UserRole = 'admin' | 'staff' | 'user';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  created_at: string;
}

export interface SetupStatus {
  hasAdmin: boolean;
  totalUsers: number;
}

export type TicketPriority = 'Critical' | 'High' | 'Medium' | 'Low';
export type TicketStatus = 'Open' | 'In Progress' | 'Resolved' | 'Closed';

export interface TicketHistoryNode {
  id: number;
  ticket_id: number;
  prev_node_id: number | null;
  action: string;
  details: string;
  actor_id: number | null;
  actor_name: string;
  created_at: string;
}

export interface Ticket {
  id: number;
  ticket_code: string;
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  category: string;
  submitted_by: number;
  submitted_by_name?: string;
  assigned_to: number | null;
  assigned_to_name?: string | null;
  estimated_minutes: number;
  created_at: string;
  updated_at: string;
  heap_rank?: number;
  history?: TicketHistoryNode[];
}

export type ProjectStatus = 'Active' | 'Completed' | 'On Hold';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed';

export interface Project {
  id: number;
  name: string;
  description: string;
  owner_id: number;
  owner_name?: string;
  start_date: string;
  deadline: string;
  status: ProjectStatus;
  created_at: string;
  task_count?: number;
  completed_count?: number;
}

export interface ProjectTask {
  id: number;
  project_id: number;
  title: string;
  description: string;
  assigned_to: number | null;
  assigned_to_name?: string | null;
  priority: TicketPriority;
  duration_hours: number;
  start_date: string;
  deadline: string;
  status: TaskStatus;
  seq_order: number;
  next_task_id: number | null;
  created_at: string;
}

export interface TaskDependency {
  id: number;
  project_id: number;
  task_id: number;
  depends_on_task_id: number;
}

export interface Patient {
  id: number;
  patient_code: string;
  full_name: string;
  age: number;
  contact: string;
  blood_type: string;
  user_id: number | null;
  created_at: string;
}

export type AppointmentPriority = 'normal' | 'emergency';
export type AppointmentStatus = 'Waiting' | 'Called' | 'In Consultation' | 'Completed' | 'Cancelled';

export interface Appointment {
  id: number;
  queue_number: string;
  patient_id: number;
  patient_name: string;
  patient_code?: string;
  booked_by_user_id: number | null;
  doctor_name: string;
  department: string;
  appointment_date: string;
  appointment_time: string;
  priority_level: AppointmentPriority;
  status: AppointmentStatus;
  symptoms: string;
  arrival_seq: number;
  estimated_wait_minutes: number;
  next_appointment_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: number;
  actor_id: number | null;
  actor_name: string;
  action: string;
  module: string;
  details: string;
  created_at: string;
}

export type CsvImportTarget = 'records' | 'tasks' | 'tickets';

export interface CsvImportHistoryItem {
  id: number;
  filename: string;
  file_hash: string;
  target_type: CsvImportTarget;
  total_rows: number;
  imported_count: number;
  error_count: number;
  status: 'Completed' | 'Partial' | 'Failed';
  uploaded_by: number | null;
  uploaded_by_name: string;
  created_at: string;
}

export interface ImportedRecord {
  id: number;
  import_id: number;
  record_key: string;
  target_type: CsvImportTarget;
  title: string;
  category: string;
  priority: string;
  status: string;
  assignee_name: string;
  due_date: string | null;
  raw_data_json: string;
  created_at: string;
}

export interface DashboardSummary {
  metrics: {
    totalUsers: number;
    totalTasks: number;
    totalProjects: number;
    totalImportedRecords: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    urgentTickets: number;
    openTickets: number;
    todayAppointments: number;
    waitingPatients: number;
    emergencyWaiting: number;
  };
  currentlyServing: Appointment | null;
  nextInQueue: Appointment | null;
  upcomingDeadlines: Array<ProjectTask & { project_name: string; is_overdue: boolean }>;
  urgentTicketHeapTop: Ticket[];
  ticketStatusBreakdown: Array<{ label: string; count: number }>;
  priorityDistribution: Array<{ priority: string; tickets: number; tasks: number }>;
  taskStatusBreakdown: Array<{ label: string; count: number }>;
  recentActivities: ActivityLog[];
  csvImportHistory: CsvImportHistoryItem[];
  importedRecords: ImportedRecord[];
}
