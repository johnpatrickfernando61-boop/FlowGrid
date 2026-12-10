import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { db } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signAuthToken,
  revokeAuthToken,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { parseAndValidateCsv } from './src/lib/csvParser.ts';
import { MaxHeapPriorityQueue, PRIORITY_WEIGHT, type HeapItem } from './src/dsa/priorityQueue.ts';
import { FIFOQueue } from './src/dsa/queue.ts';
import { SinglyLinkedList } from './src/dsa/linkedList.ts';
import { DirectedTaskGraph } from './src/dsa/graph.ts';
import { compareAllSchedulers, type SchedulableTask } from './src/dsa/scheduling.ts';
import type {
  Appointment,
  AppointmentPriority,
  AppointmentStatus,
  CsvImportTarget,
  ProjectTask,
  TaskStatus,
  Ticket,
  TicketHistoryNode,
  TicketPriority,
  TicketStatus,
  UserRole,
} from './src/types/domain.ts';

const VALID_TICKET_PRIORITIES: TicketPriority[] = ['Critical', 'High', 'Medium', 'Low'];
const VALID_TICKET_STATUSES: TicketStatus[] = ['Open', 'In Progress', 'Resolved', 'Closed'];
const VALID_TASK_STATUSES: TaskStatus[] = ['Pending', 'In Progress', 'Completed'];
const VALID_APPT_STATUSES: AppointmentStatus[] = ['Waiting', 'Called', 'In Consultation', 'Completed', 'Cancelled'];
const VALID_ROLES: UserRole[] = ['admin', 'staff', 'user'];
const VALID_IMPORT_TARGETS: CsvImportTarget[] = ['records', 'tasks', 'tickets'];

function logActivity(
  actorId: number | null,
  actorName: string,
  action: string,
  module: string,
  details: string
): void {
  db.prepare(
    'INSERT INTO activity_logs (actor_id, actor_name, action, module, details) VALUES (?, ?, ?, ?, ?)'
  ).run(actorId, actorName, action, module, details);
}

function recalculateClinicWaitTimes(): void {
  const waiting = db
    .prepare(
      `SELECT id, priority_level, arrival_seq FROM appointments
       WHERE status = 'Waiting'
       ORDER BY CASE WHEN priority_level = 'emergency' THEN 0 ELSE 1 END, arrival_seq ASC`
    )
    .all() as Array<{ id: number; priority_level: AppointmentPriority; arrival_seq: number }>;

  const stmt = db.prepare('UPDATE appointments SET estimated_wait_minutes = ? WHERE id = ?');
  waiting.forEach((row, index) => {
    const minutes = row.priority_level === 'emergency' ? index * 5 + 5 : index * 15 + 10;
    stmt.run(minutes, row.id);
  });
}

function appendTicketHistory(
  ticketId: number,
  action: string,
  details: string,
  actorId: number | null,
  actorName: string
): void {
  const lastNode = db
    .prepare('SELECT id FROM ticket_history WHERE ticket_id = ? ORDER BY id DESC LIMIT 1')
    .get(ticketId) as { id: number } | undefined;

  db.prepare(
    `INSERT INTO ticket_history (ticket_id, prev_node_id, action, details, actor_id, actor_name)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(ticketId, lastNode?.id ?? null, action, details, actorId, actorName);
}

function fetchTicketsWithHistory(whereSql = '', params: Array<string | number> = []): Ticket[] {
  const rows = db
    .prepare(
      `SELECT t.*, sub.name as submitted_by_name, asg.name as assigned_to_name
       FROM tickets t
       LEFT JOIN users sub ON sub.id = t.submitted_by
       LEFT JOIN users asg ON asg.id = t.assigned_to
       ${whereSql}
       ORDER BY t.id DESC`
    )
    .all(...params) as unknown as Ticket[];

  if (rows.length === 0) return [];

  const historyRows = db
    .prepare('SELECT * FROM ticket_history ORDER BY id ASC')
    .all() as unknown as TicketHistoryNode[];

  const historyMap = new Map<number, TicketHistoryNode[]>();
  for (const h of historyRows) {
    const list = historyMap.get(h.ticket_id) ?? [];
    list.push(h);
    historyMap.set(h.ticket_id, list);
  }

  const activeTickets = rows.filter((t) => t.status === 'Open' || t.status === 'In Progress');
  const pq = new MaxHeapPriorityQueue<Ticket>(
    activeTickets.map((t) => ({
      id: t.id,
      label: `${t.ticket_code}: ${t.title}`,
      priority: PRIORITY_WEIGHT[t.priority] ?? 1,
      arrivalOrder: t.id,
      payload: t,
    }))
  );
  const drained = pq.drainSorted();
  const rankMap = new Map<number, number>();
  drained.forEach((item, idx) => {
    rankMap.set(Number(item.id), idx + 1);
  });

  return rows.map((t) => {
    const list = new SinglyLinkedList<TicketHistoryNode & { label: string }>();
    for (const node of historyMap.get(t.id) ?? []) {
      list.append({ ...node, label: node.action });
    }
    return {
      ...t,
      heap_rank: rankMap.get(t.id),
      history: list.toArray(),
    };
  });
}

function buildClinicQueues() {
  const active = db
    .prepare(
      `SELECT a.*, p.full_name as patient_name, p.patient_code
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.status IN ('Waiting', 'Called', 'In Consultation')
       ORDER BY a.arrival_seq ASC`
    )
    .all() as unknown as Appointment[];

  const waiting = active.filter((a) => a.status === 'Waiting');

  const emergencyHeap = new MaxHeapPriorityQueue<Appointment>(
    waiting
      .filter((a) => a.priority_level === 'emergency')
      .map((a) => ({
        id: a.id,
        label: `${a.queue_number} (${a.patient_name})`,
        priority: 10,
        arrivalOrder: a.arrival_seq,
        payload: a,
      }))
  );

  const regularQueue = new FIFOQueue<Appointment & { label: string }>(
    waiting
      .filter((a) => a.priority_level === 'normal')
      .map((a) => ({ ...a, label: `${a.queue_number} (${a.patient_name})` }))
  );

  const nextEmergency = emergencyHeap.peek()?.payload ?? null;
  const nextRegular = regularQueue.peek() ?? null;
  const nextInQueue = nextEmergency ?? nextRegular ?? null;

  const currentlyServing =
    active.find((a) => a.status === 'In Consultation') ??
    active.find((a) => a.status === 'Called') ??
    null;

  return { emergencyHeap, regularQueue, nextInQueue, currentlyServing };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // --- FIRST ADMIN BOOTSTRAP & AUTHENTICATION ---
  app.get('/api/auth/setup-status', (_req, res) => {
    const adminRow = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
    const totalRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
    res.json({
      hasAdmin: adminRow.count > 0,
      totalUsers: totalRow.count,
    });
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    const { name, email, password, confirmPassword } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof confirmPassword !== 'string' ||
      name.trim().length < 2 ||
      name.trim().length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      password.length < 6
    ) {
      res.status(400).json({
        error: 'Provide a valid full name, email address, and password (minimum 6 characters).',
      });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Password and Confirm Password do not match.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const existingAdmin = db
        .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'")
        .get() as { count: number };
      if (existingAdmin.count > 0) {
        db.exec('ROLLBACK');
        res.status(403).json({
          error: 'First administrator is already registered. Public admin registration is disabled.',
        });
        return;
      }

      const existingEmail = db
        .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
        .get(email.trim());
      if (existingEmail) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'This email address is already registered.' });
        return;
      }

      const hash = hashPassword(password);
      const info = db
        .prepare('INSERT INTO users (name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)')
        .run(name.trim(), email.trim().toLowerCase(), hash, 'admin', 'Administration');

      const adminId = Number(info.lastInsertRowid);
      logActivity(
        adminId,
        name.trim(),
        'Admin Setup Completed',
        'Authentication',
        `Initial administrator account (${email.trim().toLowerCase()}) created.`
      );
      db.exec('COMMIT');

      res.status(201).json({
        created: true,
        message: 'Administrator account created. Please sign in to access FlowGrid.',
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      console.error('Setup admin failed:', err);
      res.status(500).json({ error: 'Failed to create initial administrator account.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const adminRow = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
    if (adminRow.count === 0) {
      res.status(403).json({ error: 'Initial administrator setup is required before signing in.' });
      return;
    }

    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, name, email, password_hash, role, department, created_at FROM users WHERE lower(email) = lower(?)')
      .get(email.trim()) as
      | { id: number; name: string; email: string; password_hash: string; role: UserRole; department: string; created_at: string }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      department: row.department,
      created_at: row.created_at,
    };
    const token = signAuthToken(user);
    logActivity(user.id, user.name, 'Signed In', 'Authentication', `User signed in with role ${user.role}.`);
    res.json({ token, user });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.token) {
      revokeAuthToken(req.token);
    }
    logActivity(req.user!.id, req.user!.name, 'Signed Out', 'Authentication', 'Session ended cleanly.');
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // --- USER MANAGEMENT (ADMIN / STAFF) ---
  app.get('/api/users', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user!.role === 'admin') {
      const users = db
        .prepare('SELECT id, name, email, role, department, created_at FROM users ORDER BY id ASC')
        .all();
      res.json(users);
      return;
    }
    if (req.user!.role === 'staff') {
      const staffDirectory = db
        .prepare('SELECT id, name, role, department FROM users ORDER BY name ASC')
        .all();
      res.json(staffDirectory);
      return;
    }
    res.status(403).json({ error: 'Insufficient permissions.' });
  });

  app.post('/api/users', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { name, email, password, role, department } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !VALID_ROLES.includes(role) ||
      name.trim().length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      password.length < 6
    ) {
      res.status(400).json({ error: 'Valid name, email, password (min 6 chars), and role are required.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email.trim());
    if (existing) {
      res.status(409).json({ error: 'Email is already registered.' });
      return;
    }

    const dept = typeof department === 'string' && department.trim() ? department.trim().slice(0, 80) : 'Operations';
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)')
      .run(name.trim(), email.trim().toLowerCase(), hashPassword(password), role, dept);

    const newUserId = Number(result.lastInsertRowid);
    if (role === 'user') {
      db.prepare('INSERT INTO patients (patient_code, full_name, age, contact, blood_type, user_id) VALUES (?, ?, ?, ?, ?, ?)')
        .run(`PT-${200 + newUserId}`, name.trim(), 28, email.trim().toLowerCase(), 'O+', newUserId);
    }

    logActivity(
      req.user!.id,
      req.user!.name,
      'User Created',
      'User Management',
      `Created ${role} account for ${name.trim()} (${email.trim().toLowerCase()}).`
    );

    const created = db
      .prepare('SELECT id, name, email, role, department, created_at FROM users WHERE id = ?')
      .get(newUserId);
    res.status(201).json(created);
  });

  app.patch('/api/users/:id/role', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    const { role } = req.body ?? {};
    if (!Number.isInteger(targetId) || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid user ID or role.' });
      return;
    }
    if (targetId === req.user!.id && role !== 'admin') {
      res.status(400).json({ error: 'You cannot demote your own active admin account.' });
      return;
    }
    const info = db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, targetId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const updated = db
      .prepare('SELECT id, name, email, role, department, created_at FROM users WHERE id = ?')
      .get(targetId) as { name: string; role: string };

    logActivity(
      req.user!.id,
      req.user!.name,
      'Role Updated',
      'User Management',
      `Updated ${updated.name} role to ${updated.role}.`
    );
    res.json(updated);
  });

  app.delete('/api/users/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own active admin account.' });
      return;
    }
    const target = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(targetId) as
      | { id: number; name: string; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    logActivity(
      req.user!.id,
      req.user!.name,
      'User Deleted',
      'User Management',
      `Removed user account ${target.name} (${target.email}).`
    );
    res.json({ deleted: true });
  });

  // --- DASHBOARD SUMMARY ---
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const userCountRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
    const projectCountRow = db.prepare('SELECT COUNT(*) as count FROM projects').get() as { count: number };
    const importedCountRow = db.prepare('SELECT COUNT(*) as count FROM imported_records').get() as { count: number };

    const taskRows = db
      .prepare(
        `SELECT pt.*, p.name as project_name, u.name as assigned_to_name
         FROM project_tasks pt
         JOIN projects p ON p.id = pt.project_id
         LEFT JOIN users u ON u.id = pt.assigned_to`
      )
      .all() as unknown as Array<ProjectTask & { project_name: string }>;

    const allTickets = fetchTicketsWithHistory();
    const visibleTickets =
      req.user!.role === 'user'
        ? allTickets.filter((t) => t.submitted_by === req.user!.id)
        : allTickets;

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayAppts = db
      .prepare('SELECT * FROM appointments WHERE appointment_date = ?')
      .all(todayStr) as unknown as Appointment[];

    const { emergencyHeap, regularQueue, nextInQueue, currentlyServing } = buildClinicQueues();

    const urgentTicketsList = visibleTickets.filter(
      (t) => (t.status === 'Open' || t.status === 'In Progress') && (t.priority === 'Critical' || t.priority === 'High')
    );
    const urgentHeap = new MaxHeapPriorityQueue<Ticket>(
      urgentTicketsList.map((t) => ({
        id: t.id,
        label: t.title,
        priority: PRIORITY_WEIGHT[t.priority] ?? 1,
        arrivalOrder: t.id,
        payload: t,
      }))
    );

    const upcomingDeadlines = taskRows
      .filter((t) => t.status !== 'Completed')
      .sort((a, b) => a.deadline.localeCompare(b.deadline))
      .slice(0, 5)
      .map((t) => ({
        ...t,
        is_overdue: t.deadline < todayStr,
      }));

    const ticketStatusBreakdown = VALID_TICKET_STATUSES.map((status) => ({
      label: status,
      count: visibleTickets.filter((t) => t.status === status).length,
    }));

    const taskStatusBreakdown = VALID_TASK_STATUSES.map((status) => ({
      label: status,
      count: taskRows.filter((t) => t.status === status).length,
    }));

    const priorityDistribution = VALID_TICKET_PRIORITIES.map((priority) => ({
      priority,
      tickets: visibleTickets.filter((t) => t.priority === priority).length,
      tasks: taskRows.filter((t) => t.priority === priority).length,
    }));

    const recentActivities =
      req.user!.role === 'admin'
        ? db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 12').all()
        : db.prepare('SELECT * FROM activity_logs WHERE actor_id = ? ORDER BY id DESC LIMIT 12').all(req.user!.id);

    const csvImportHistory =
      req.user!.role === 'admin' || req.user!.role === 'staff'
        ? db.prepare('SELECT * FROM csv_imports ORDER BY id DESC LIMIT 20').all()
        : [];

    const importedRecords =
      req.user!.role === 'admin' || req.user!.role === 'staff'
        ? db.prepare('SELECT * FROM imported_records ORDER BY id DESC LIMIT 50').all()
        : [];

    const sanitizeAppt = (appt: Appointment | null): Appointment | null => {
      if (!appt) return null;
      if (req.user!.role !== 'user' || appt.booked_by_user_id === req.user!.id) return appt;
      return {
        ...appt,
        patient_name: `Patient ${appt.queue_number}`,
        symptoms: 'Confidential',
      };
    };

    res.json({
      metrics: {
        totalUsers: userCountRow.count,
        totalTasks: taskRows.length,
        totalProjects: projectCountRow.count,
        totalImportedRecords: importedCountRow.count,
        pendingTasks: taskRows.filter((t) => t.status === 'Pending').length,
        inProgressTasks: taskRows.filter((t) => t.status === 'In Progress').length,
        completedTasks: taskRows.filter((t) => t.status === 'Completed').length,
        urgentTickets: urgentTicketsList.length,
        openTickets: visibleTickets.filter((t) => t.status === 'Open' || t.status === 'In Progress').length,
        todayAppointments: todayAppts.length,
        waitingPatients: emergencyHeap.size() + regularQueue.size(),
        emergencyWaiting: emergencyHeap.size(),
      },
      currentlyServing: sanitizeAppt(currentlyServing),
      nextInQueue: sanitizeAppt(nextInQueue),
      upcomingDeadlines,
      urgentTicketHeapTop: urgentHeap.drainSorted().slice(0, 5).map((item) => item.payload),
      ticketStatusBreakdown,
      priorityDistribution,
      taskStatusBreakdown,
      recentActivities,
      csvImportHistory,
      importedRecords,
    });
  });

  // --- CSV IMPORT ENDPOINTS (ADMIN) ---
  app.get('/api/imports/csv', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
    const history = db.prepare('SELECT * FROM csv_imports ORDER BY id DESC').all();
    const records = db.prepare('SELECT * FROM imported_records ORDER BY id DESC LIMIT 100').all();
    res.json({ history, records });
  });

  app.post('/api/imports/csv', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { filename, content, targetType, projectId } = req.body ?? {};
    if (typeof filename !== 'string' || typeof content !== 'string' || !filename.trim() || !content.trim()) {
      res.status(400).json({ error: 'Valid CSV filename and file content are required.' });
      return;
    }

    if (!filename.toLowerCase().endsWith('.csv')) {
      res.status(400).json({ error: 'Only .csv files are accepted.' });
      return;
    }

    const safeTarget: CsvImportTarget = VALID_IMPORT_TARGETS.includes(targetType) ? targetType : 'records';
    const cleanContent = content.replace(/^\uFEFF/, '');
    const fileHash = crypto.createHash('sha256').update(cleanContent).digest('hex');

    // Duplicate file guard
    const duplicateFile = db
      .prepare('SELECT id, filename, created_at FROM csv_imports WHERE file_hash = ? AND target_type = ?')
      .get(fileHash, safeTarget) as { id: number; filename: string; created_at: string } | undefined;

    if (duplicateFile) {
      res.status(409).json({
        error: `Duplicate import blocked: "${duplicateFile.filename}" with identical content was already imported on ${duplicateFile.created_at}.`,
      });
      return;
    }

    const parsed = parseAndValidateCsv(cleanContent, safeTarget);
    if (!parsed.validFormat) {
      res.status(400).json({ error: parsed.formatError || 'Invalid CSV format.' });
      return;
    }

    const rowErrors: Array<{ rowNumber: number; errors: string[] }> = [];
    const existingKeysStmt = db.prepare('SELECT id FROM imported_records WHERE record_key = ?');

    const readyRows = parsed.rows.filter((row) => {
      if (!row.valid) {
        rowErrors.push({ rowNumber: row.rowNumber, errors: row.errors });
        return false;
      }
      const exists = existingKeysStmt.get(row.normalized.recordKey);
      if (exists) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          errors: [`Duplicate record already exists in database ("${row.normalized.title}").`],
        });
        return false;
      }
      return true;
    });

    if (readyRows.length === 0) {
      res.status(400).json({
        error: 'No valid new records found to import. Check row validation errors below.',
        rowErrors,
      });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');

      const importStatus = rowErrors.length > 0 ? 'Partial' : 'Completed';
      const importInfo = db
        .prepare(
          `INSERT INTO csv_imports (filename, file_hash, target_type, total_rows, imported_count, error_count, status, uploaded_by, uploaded_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          filename.trim().slice(0, 255),
          fileHash,
          safeTarget,
          parsed.rows.length,
          readyRows.length,
          rowErrors.length,
          importStatus,
          req.user!.id,
          req.user!.name
        );

      const importId = Number(importInfo.lastInsertRowid);
      const insertImportedRecord = db.prepare(
        `INSERT INTO imported_records (import_id, record_key, target_type, title, category, priority, status, assignee_name, due_date, raw_data_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      let resolvedProjectId: number | null = null;
      if (safeTarget === 'tasks') {
        if (Number.isInteger(Number(projectId)) && Number(projectId) > 0) {
          const pExists = db.prepare('SELECT id FROM projects WHERE id = ?').get(Number(projectId)) as
            | { id: number }
            | undefined;
          if (pExists) resolvedProjectId = pExists.id;
        }
        if (!resolvedProjectId) {
          const today = new Date().toISOString().slice(0, 10);
          const nextWeek = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
          const pInfo = db
            .prepare(
              `INSERT INTO projects (name, description, owner_id, start_date, deadline, status)
               VALUES (?, ?, ?, ?, ?, 'Active')`
            )
            .run(
              `Imported: ${filename.replace(/\.csv$/i, '').slice(0, 120)}`,
              `Project created automatically from CSV import (${filename}).`,
              req.user!.id,
              today,
              nextWeek
            );
          resolvedProjectId = Number(pInfo.lastInsertRowid);
        }
      }

      const maxTicketRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM tickets').get() as { maxId: number };
      let nextTicketNum = 1001 + maxTicketRow.maxId;

      for (const row of readyRows) {
        const n = row.normalized;
        insertImportedRecord.run(
          importId,
          n.recordKey,
          safeTarget,
          n.title,
          n.category,
          n.priority,
          n.status,
          n.assigneeName,
          n.dueDate,
          JSON.stringify(row.raw)
        );

        if (safeTarget === 'tasks' && resolvedProjectId) {
          const tailTask = db
            .prepare('SELECT id, seq_order FROM project_tasks WHERE project_id = ? ORDER BY seq_order DESC, id DESC LIMIT 1')
            .get(resolvedProjectId) as { id: number; seq_order: number } | undefined;
          const nextSeq = (tailTask?.seq_order ?? 0) + 1;
          const taskStatus: TaskStatus = VALID_TASK_STATUSES.includes(n.status as TaskStatus)
            ? (n.status as TaskStatus)
            : 'Pending';

          const tInfo = db
            .prepare(
              `INSERT INTO project_tasks (project_id, title, description, assigned_to, priority, duration_hours, start_date, deadline, status, seq_order)
               VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              resolvedProjectId,
              n.title.slice(0, 180),
              n.description,
              n.priority,
              n.durationHours,
              n.startDate,
              n.dueDate >= n.startDate ? n.dueDate : n.startDate,
              taskStatus,
              nextSeq
            );
          const newTaskId = Number(tInfo.lastInsertRowid);
          if (tailTask) {
            db.prepare('UPDATE project_tasks SET next_task_id = ? WHERE id = ?').run(newTaskId, tailTask.id);
          }
        } else if (safeTarget === 'tickets') {
          const ticketCode = `HD-${nextTicketNum++}`;
          const ticketStatus: TicketStatus = VALID_TICKET_STATUSES.includes(n.status as TicketStatus)
            ? (n.status as TicketStatus)
            : 'Open';
          const tkInfo = db
            .prepare(
              `INSERT INTO tickets (ticket_code, title, description, priority, status, category, submitted_by, assigned_to, estimated_minutes)
               VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
            )
            .run(
              ticketCode,
              n.title.slice(0, 200),
              n.description,
              n.priority,
              ticketStatus,
              n.category.slice(0, 60),
              req.user!.id,
              n.durationHours * 15
            );
          appendTicketHistory(
            Number(tkInfo.lastInsertRowid),
            'CSV Imported',
            `Imported from ${filename} into ${ticketPriorityLabel(n.priority)} priority queue.`,
            req.user!.id,
            req.user!.name
          );
        }
      }

      logActivity(
        req.user!.id,
        req.user!.name,
        'CSV Imported',
        'CSV Import',
        `Imported ${readyRows.length} ${safeTarget} record(s) from "${filename.trim()}" (${rowErrors.length} invalid/duplicate skipped).`
      );

      db.exec('COMMIT');

      const importRecord = db.prepare('SELECT * FROM csv_imports WHERE id = ?').get(importId);
      res.status(201).json({
        importRecord,
        importedCount: readyRows.length,
        errorCount: rowErrors.length,
        rowErrors,
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      console.error('CSV import failed:', err);
      res.status(500).json({ error: 'Database transaction failed while importing CSV.' });
    }
  });

  // --- MODULE 1: HELPDESK TICKETS ---
  app.get('/api/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
    const tickets =
      req.user!.role === 'user'
        ? fetchTicketsWithHistory('WHERE t.submitted_by = ?', [req.user!.id])
        : fetchTicketsWithHistory();

    const openTickets = tickets.filter((t) => t.status === 'Open');
    const heap = new MaxHeapPriorityQueue<Ticket>(
      openTickets.map((t) => ({
        id: t.id,
        label: `${t.ticket_code} · ${t.title}`,
        priority: PRIORITY_WEIGHT[t.priority] ?? 1,
        arrivalOrder: t.id,
        payload: t,
      }))
    );

    res.json({
      tickets,
      heapNext: heap.peek()?.payload ?? null,
      heapArray: heap.toHeapArray().map((h) => ({ id: h.id, label: h.label, priority: h.priority })),
    });
  });

  app.post('/api/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
    const { title, description, priority, category, assigned_to, estimated_minutes } = req.body ?? {};
    if (
      typeof title !== 'string' ||
      typeof description !== 'string' ||
      title.trim().length < 3 ||
      title.trim().length > 200 ||
      description.trim().length < 5
    ) {
      res.status(400).json({ error: 'Title (3-200 chars) and description (min 5 chars) are required.' });
      return;
    }

    const safePriority: TicketPriority = VALID_TICKET_PRIORITIES.includes(priority) ? priority : 'Medium';
    const safeCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'Software';
    const safeEst = Number.isFinite(Number(estimated_minutes))
      ? Math.min(480, Math.max(10, Number(estimated_minutes)))
      : safePriority === 'Critical'
      ? 45
      : safePriority === 'High'
      ? 60
      : 90;

    const assignee =
      (req.user!.role === 'admin' || req.user!.role === 'staff') && Number.isInteger(Number(assigned_to))
        ? Number(assigned_to)
        : null;

    const maxIdRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM tickets').get() as { maxId: number };
    const code = `HD-${1001 + maxIdRow.maxId}`;

    const result = db
      .prepare(
        `INSERT INTO tickets (ticket_code, title, description, priority, status, category, submitted_by, assigned_to, estimated_minutes)
         VALUES (?, ?, ?, ?, 'Open', ?, ?, ?, ?)`
      )
      .run(code, title.trim(), description.trim(), safePriority, safeCategory, req.user!.id, assignee, safeEst);

    const ticketId = Number(result.lastInsertRowid);
    appendTicketHistory(
      ticketId,
      'Created',
      `Ticket ${code} created with ${safePriority} priority and inserted into Max-Heap queue.`,
      req.user!.id,
      req.user!.name
    );
    logActivity(req.user!.id, req.user!.name, 'Ticket Created', 'Helpdesk', `Submitted ${code}: ${title.trim()}`);

    const created = fetchTicketsWithHistory('WHERE t.id = ?', [ticketId])[0];
    res.status(201).json(created);
  });

  app.post('/api/tickets/process-next', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const openTickets = fetchTicketsWithHistory("WHERE t.status = 'Open'");
    if (openTickets.length === 0) {
      res.status(404).json({ error: 'No Open tickets remaining in the Priority Queue.' });
      return;
    }

    const heapItems: HeapItem<Ticket>[] = openTickets.map((t) => ({
      id: t.id,
      label: `${t.ticket_code}: ${t.title}`,
      priority: PRIORITY_WEIGHT[t.priority] ?? 1,
      arrivalOrder: t.id,
      payload: t,
    }));

    const heap = new MaxHeapPriorityQueue<Ticket>(heapItems);
    const extracted = heap.extractMax();
    if (!extracted) {
      res.status(404).json({ error: 'Priority Queue is empty.' });
      return;
    }

    const ticket = extracted.payload;
    const assigneeId = ticket.assigned_to ?? req.user!.id;

    db.prepare("UPDATE tickets SET status = 'In Progress', assigned_to = ?, updated_at = datetime('now') WHERE id = ?").run(
      assigneeId,
      ticket.id
    );

    appendTicketHistory(
      ticket.id,
      'Dequeued from Max-Heap',
      `Extracted as highest-priority ticket (${ticket.priority}, weight ${extracted.priority}) and moved to In Progress.`,
      req.user!.id,
      req.user!.name
    );
    logActivity(req.user!.id, req.user!.name, 'Ticket Processed', 'Helpdesk', `Dequeued ${ticket.ticket_code} via Max-Heap.`);

    const updated = fetchTicketsWithHistory('WHERE t.id = ?', [ticket.id])[0];
    res.json({
      processedTicket: updated,
      heapTrace: heap.getTrace(),
    });
  });

  app.patch('/api/tickets/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as Ticket | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    if (req.user!.role === 'user' && existing.submitted_by !== req.user!.id) {
      res.status(403).json({ error: 'You can only edit your own tickets.' });
      return;
    }

    const { title, description, priority, status, category, assigned_to, estimated_minutes } = req.body ?? {};
    const nextTitle = typeof title === 'string' && title.trim().length >= 3 ? title.trim().slice(0, 200) : existing.title;
    const nextDesc =
      typeof description === 'string' && description.trim().length >= 5 ? description.trim() : existing.description;
    const nextCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : existing.category;

    let nextPriority = existing.priority;
    let nextStatus = existing.status;
    let nextAssignee = existing.assigned_to;
    let nextEst = existing.estimated_minutes;

    if (req.user!.role === 'admin' || req.user!.role === 'staff') {
      if (VALID_TICKET_PRIORITIES.includes(priority)) nextPriority = priority;
      if (VALID_TICKET_STATUSES.includes(status)) nextStatus = status;
      if (assigned_to === null || assigned_to === '') nextAssignee = null;
      else if (Number.isInteger(Number(assigned_to))) nextAssignee = Number(assigned_to);
      if (Number.isFinite(Number(estimated_minutes))) {
        nextEst = Math.min(480, Math.max(10, Number(estimated_minutes)));
      }
    } else if (VALID_TICKET_PRIORITIES.includes(priority)) {
      nextPriority = priority;
    }

    db.prepare(
      `UPDATE tickets
       SET title = ?, description = ?, priority = ?, status = ?, category = ?, assigned_to = ?, estimated_minutes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextTitle, nextDesc, nextPriority, nextStatus, nextCategory, nextAssignee, nextEst, ticketId);

    const changes: string[] = [];
    if (nextStatus !== existing.status) changes.push(`Status: ${existing.status} -> ${nextStatus}`);
    if (nextPriority !== existing.priority) changes.push(`Priority: ${existing.priority} -> ${nextPriority}`);
    if (nextAssignee !== existing.assigned_to) changes.push('Updated staff assignment');
    if (nextTitle !== existing.title || nextDesc !== existing.description) changes.push('Updated ticket details');

    if (changes.length > 0) {
      appendTicketHistory(
        ticketId,
        nextStatus !== existing.status ? `Status -> ${nextStatus}` : 'Updated',
        changes.join(' · '),
        req.user!.id,
        req.user!.name
      );
      logActivity(req.user!.id, req.user!.name, 'Ticket Updated', 'Helpdesk', `${existing.ticket_code}: ${changes.join(', ')}`);
    }

    const updated = fetchTicketsWithHistory('WHERE t.id = ?', [ticketId])[0];
    res.json(updated);
  });

  app.delete('/api/tickets/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as Ticket | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    const canDelete =
      req.user!.role === 'admin' ||
      req.user!.role === 'staff' ||
      (existing.submitted_by === req.user!.id && existing.status === 'Open');

    if (!canDelete) {
      res.status(403).json({ error: 'Insufficient permissions to delete this ticket.' });
      return;
    }

    db.prepare('DELETE FROM tickets WHERE id = ?').run(ticketId);
    logActivity(req.user!.id, req.user!.name, 'Ticket Deleted', 'Helpdesk', `Deleted ticket ${existing.ticket_code}.`);
    res.json({ deleted: true });
  });

  // --- MODULE 2: PROJECT TASK SCHEDULER ---
  app.get('/api/projects', requireAuth, (_req, res) => {
    const projects = db
      .prepare(
        `SELECT p.*, u.name as owner_name,
          (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id) as task_count,
          (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id AND pt.status = 'Completed') as completed_count
         FROM projects p
         LEFT JOIN users u ON u.id = p.owner_id
         ORDER BY p.id DESC`
      )
      .all();
    res.json(projects);
  });

  app.post('/api/projects', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const { name, description, start_date, deadline } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      typeof description !== 'string' ||
      typeof start_date !== 'string' ||
      typeof deadline !== 'string' ||
      name.trim().length < 3 ||
      deadline < start_date
    ) {
      res.status(400).json({ error: 'Valid project name, description, and start/deadline dates are required.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO projects (name, description, owner_id, start_date, deadline, status)
         VALUES (?, ?, ?, ?, ?, 'Active')`
      )
      .run(name.trim().slice(0, 160), description.trim(), req.user!.id, start_date, deadline);

    logActivity(req.user!.id, req.user!.name, 'Project Created', 'Projects', `Created project "${name.trim()}".`);
    const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json(created);
  });

  app.delete('/api/projects/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const existing = db.prepare('SELECT name FROM projects WHERE id = ?').get(projectId) as { name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
    logActivity(req.user!.id, req.user!.name, 'Project Deleted', 'Projects', `Deleted project "${existing.name}".`);
    res.json({ deleted: true });
  });

  app.get('/api/projects/:id/details', requireAuth, (req, res) => {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const project = db
      .prepare(
        `SELECT p.*, u.name as owner_name FROM projects p LEFT JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
      )
      .get(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const tasks = db
      .prepare(
        `SELECT pt.*, u.name as assigned_to_name
         FROM project_tasks pt
         LEFT JOIN users u ON u.id = pt.assigned_to
         WHERE pt.project_id = ?
         ORDER BY pt.seq_order ASC, pt.id ASC`
      )
      .all(projectId) as unknown as ProjectTask[];

    const dependencies = db
      .prepare('SELECT * FROM task_dependencies WHERE project_id = ? ORDER BY id ASC')
      .all(projectId) as unknown as Array<{ id: number; project_id: number; task_id: number; depends_on_task_id: number }>;

    const graph = new DirectedTaskGraph(
      tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, status: t.status })),
      dependencies.map((d) => ({ from: d.depends_on_task_id, to: d.task_id }))
    );
    const topologicalSort = graph.topologicalSort();

    const topoIndex = new Map<number, number>();
    topologicalSort.order.forEach((id, idx) => topoIndex.set(id, idx));

    const schedulableTasks: SchedulableTask[] = tasks.map((t) => ({
      id: t.id,
      title: t.title,
      durationHours: t.duration_hours,
      priority: t.priority,
      arrivalOrder: topoIndex.get(t.id) ?? t.seq_order,
      status: t.status,
    }));

    const quantum = Math.min(12, Math.max(1, Number(req.query.quantum) || 4));
    const schedulingComparisons = compareAllSchedulers(schedulableTasks, quantum);

    const taskLinkedList = new SinglyLinkedList<ProjectTask & { label: string }>();
    for (const t of tasks) {
      taskLinkedList.append({ ...t, label: t.title });
    }

    res.json({
      project,
      tasks: taskLinkedList.toArray(),
      dependencies,
      topologicalSort,
      schedulingComparisons,
    });
  });

  app.post('/api/projects/:id/tasks', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const { title, description, assigned_to, priority, duration_hours, start_date, deadline } = req.body ?? {};
    if (
      typeof title !== 'string' ||
      typeof start_date !== 'string' ||
      typeof deadline !== 'string' ||
      title.trim().length < 2 ||
      deadline < start_date
    ) {
      res.status(400).json({ error: 'Valid task title and date range (deadline >= start_date) are required.' });
      return;
    }

    const safePriority: TicketPriority = VALID_TICKET_PRIORITIES.includes(priority) ? priority : 'Medium';
    const safeDuration = Math.min(100, Math.max(1, Number(duration_hours) || 4));
    const safeDesc = typeof description === 'string' ? description.trim() : '';
    const safeAssignee = Number.isInteger(Number(assigned_to)) && Number(assigned_to) > 0 ? Number(assigned_to) : null;

    const tailTask = db
      .prepare('SELECT id, seq_order FROM project_tasks WHERE project_id = ? ORDER BY seq_order DESC, id DESC LIMIT 1')
      .get(projectId) as { id: number; seq_order: number } | undefined;

    const nextSeq = (tailTask?.seq_order ?? 0) + 1;
    const info = db
      .prepare(
        `INSERT INTO project_tasks (project_id, title, description, assigned_to, priority, duration_hours, start_date, deadline, status, seq_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`
      )
      .run(projectId, title.trim().slice(0, 180), safeDesc, safeAssignee, safePriority, safeDuration, start_date, deadline, nextSeq);

    const newTaskId = Number(info.lastInsertRowid);
    if (tailTask) {
      db.prepare('UPDATE project_tasks SET next_task_id = ? WHERE id = ?').run(newTaskId, tailTask.id);
    }

    logActivity(req.user!.id, req.user!.name, 'Task Added', 'Projects', `Added task "${title.trim()}" (${safePriority}).`);

    const created = db
      .prepare(
        `SELECT pt.*, u.name as assigned_to_name FROM project_tasks pt LEFT JOIN users u ON u.id = pt.assigned_to WHERE pt.id = ?`
      )
      .get(newTaskId);
    res.status(201).json(created);
  });

  app.patch('/api/tasks/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM project_tasks WHERE id = ?').get(taskId) as ProjectTask | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const { status, priority, duration_hours, assigned_to, title, deadline } = req.body ?? {};

    if (req.user!.role === 'user') {
      if (existing.assigned_to !== req.user!.id) {
        res.status(403).json({ error: 'You can only update tasks assigned to you.' });
        return;
      }
      if (!VALID_TASK_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid task status.' });
        return;
      }
      db.prepare('UPDATE project_tasks SET status = ? WHERE id = ?').run(status, taskId);
      logActivity(req.user!.id, req.user!.name, 'Task Updated', 'Projects', `Task "${existing.title}" -> ${status}.`);
      const updated = db.prepare('SELECT * FROM project_tasks WHERE id = ?').get(taskId);
      res.json(updated);
      return;
    }

    const nextStatus = VALID_TASK_STATUSES.includes(status) ? status : existing.status;
    const nextPriority = VALID_TICKET_PRIORITIES.includes(priority) ? priority : existing.priority;
    const nextDuration = Number.isFinite(Number(duration_hours))
      ? Math.min(100, Math.max(1, Number(duration_hours)))
      : existing.duration_hours;
    const nextTitle = typeof title === 'string' && title.trim().length >= 2 ? title.trim().slice(0, 180) : existing.title;
    const nextDeadline = typeof deadline === 'string' && deadline >= existing.start_date ? deadline : existing.deadline;
    const nextAssignee =
      assigned_to === undefined
        ? existing.assigned_to
        : assigned_to === null || assigned_to === ''
        ? null
        : Number(assigned_to);

    db.prepare(
      `UPDATE project_tasks SET title = ?, status = ?, priority = ?, duration_hours = ?, deadline = ?, assigned_to = ? WHERE id = ?`
    ).run(nextTitle, nextStatus, nextPriority, nextDuration, nextDeadline, nextAssignee, taskId);

    logActivity(req.user!.id, req.user!.name, 'Task Updated', 'Projects', `Updated task "${nextTitle}" (${nextStatus}).`);

    const updated = db
      .prepare(
        `SELECT pt.*, u.name as assigned_to_name FROM project_tasks pt LEFT JOIN users u ON u.id = pt.assigned_to WHERE pt.id = ?`
      )
      .get(taskId);
    res.json(updated);
  });

  app.delete('/api/tasks/:id', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const existing = db.prepare('SELECT title FROM project_tasks WHERE id = ?').get(taskId) as { title: string } | undefined;
    db.prepare('DELETE FROM project_tasks WHERE id = ?').run(taskId);
    if (existing) {
      logActivity(req.user!.id, req.user!.name, 'Task Deleted', 'Projects', `Deleted task "${existing.title}".`);
    }
    res.json({ deleted: true });
  });

  app.post('/api/projects/:id/dependencies', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const projectId = Number(req.params.id);
    const taskId = Number(req.body?.task_id);
    const dependsOnId = Number(req.body?.depends_on_task_id);

    if (!Number.isInteger(projectId) || !Number.isInteger(taskId) || !Number.isInteger(dependsOnId)) {
      res.status(400).json({ error: 'Invalid task or dependency ID.' });
      return;
    }
    if (taskId === dependsOnId) {
      res.status(400).json({ error: 'Self-dependency creates an immediate cycle.', cycleTitles: [] });
      return;
    }

    const tasks = db
      .prepare('SELECT id, title, priority, status FROM project_tasks WHERE project_id = ?')
      .all(projectId) as unknown as Array<{ id: number; title: string; priority: string; status: string }>;
    const taskIds = new Set(tasks.map((t) => t.id));
    if (!taskIds.has(taskId) || !taskIds.has(dependsOnId)) {
      res.status(404).json({ error: 'Both tasks must belong to this project.' });
      return;
    }

    const existingDeps = db
      .prepare('SELECT task_id, depends_on_task_id FROM task_dependencies WHERE project_id = ?')
      .all(projectId) as Array<{ task_id: number; depends_on_task_id: number }>;

    if (existingDeps.some((d) => d.task_id === taskId && d.depends_on_task_id === dependsOnId)) {
      res.status(409).json({ error: 'Dependency edge already exists.' });
      return;
    }

    const graph = new DirectedTaskGraph(
      tasks,
      [...existingDeps, { task_id: taskId, depends_on_task_id: dependsOnId }].map((d) => ({
        from: d.depends_on_task_id,
        to: d.task_id,
      }))
    );

    const cycleCheck = graph.detectCycle();
    if (cycleCheck.hasCycle) {
      res.status(400).json({
        error: `Circular dependency detected: ${cycleCheck.cycleTitles.join(' -> ')}`,
        cycleTitles: cycleCheck.cycleTitles,
        cyclePath: cycleCheck.cyclePath,
      });
      return;
    }

    const info = db
      .prepare('INSERT INTO task_dependencies (project_id, task_id, depends_on_task_id) VALUES (?, ?, ?)')
      .run(projectId, taskId, dependsOnId);

    res.status(201).json({
      id: Number(info.lastInsertRowid),
      project_id: projectId,
      task_id: taskId,
      depends_on_task_id: dependsOnId,
    });
  });

  app.delete('/api/projects/:id/dependencies/:depId', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const projectId = Number(req.params.id);
    const depId = Number(req.params.depId);
    db.prepare('DELETE FROM task_dependencies WHERE id = ? AND project_id = ?').run(depId, projectId);
    res.json({ deleted: true });
  });

  // --- MODULE 3: CLINIC APPOINTMENT QUEUE ---
  app.get('/api/patients', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user!.role === 'user') {
      const own = db.prepare('SELECT * FROM patients WHERE user_id = ? ORDER BY id DESC').all(req.user!.id);
      res.json(own);
      return;
    }
    const all = db.prepare('SELECT * FROM patients ORDER BY full_name ASC').all();
    res.json(all);
  });

  app.post('/api/patients', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const { full_name, age, contact, blood_type } = req.body ?? {};
    if (typeof full_name !== 'string' || full_name.trim().length < 2 || !Number.isFinite(Number(age))) {
      res.status(400).json({ error: 'Valid patient full name and age are required.' });
      return;
    }
    const safeAge = Math.min(120, Math.max(0, Math.floor(Number(age))));
    const safeContact = typeof contact === 'string' && contact.trim() ? contact.trim().slice(0, 60) : 'N/A';
    const safeBlood = typeof blood_type === 'string' && blood_type.trim() ? blood_type.trim().slice(0, 10) : 'O+';

    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM patients').get() as { maxId: number };
    const code = `PT-${201 + maxRow.maxId}`;

    const info = db
      .prepare('INSERT INTO patients (patient_code, full_name, age, contact, blood_type) VALUES (?, ?, ?, ?, ?)')
      .run(code, full_name.trim().slice(0, 150), safeAge, safeContact, safeBlood);

    logActivity(req.user!.id, req.user!.name, 'Patient Registered', 'Clinic Queue', `Registered ${code} (${full_name.trim()}).`);
    const created = db.prepare('SELECT * FROM patients WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json(created);
  });

  app.get('/api/appointments', requireAuth, (req: AuthenticatedRequest, res) => {
    recalculateClinicWaitTimes();
    const rows = db
      .prepare(
        `SELECT a.*, p.full_name as patient_name, p.patient_code
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         ORDER BY a.appointment_date DESC, a.arrival_seq ASC`
      )
      .all() as unknown as Appointment[];

    const { emergencyHeap, regularQueue, nextInQueue, currentlyServing } = buildClinicQueues();

    const linkedList = new SinglyLinkedList<Appointment & { label: string }>();
    for (const appt of rows.filter((r) => r.status !== 'Cancelled')) {
      linkedList.append({ ...appt, label: `${appt.queue_number}` });
    }

    const maskForUser = (appt: Appointment): Appointment => {
      if (req.user!.role !== 'user' || appt.booked_by_user_id === req.user!.id) {
        return appt;
      }
      return {
        ...appt,
        patient_name: `Patient ${appt.queue_number}`,
        patient_code: 'Protected',
        symptoms: 'Confidential clinical details',
      };
    };

    res.json({
      appointments: rows.map(maskForUser),
      currentlyServing: currentlyServing ? maskForUser(currentlyServing) : null,
      nextInQueue: nextInQueue ? maskForUser(nextInQueue) : null,
      emergencyQueue: emergencyHeap.drainSorted().map((item) => maskForUser(item.payload)),
      regularQueue: regularQueue.toArray().map(maskForUser),
      linkedQueueChain: linkedList.toArray().map((node) => ({
        id: node.id,
        queue_number: node.queue_number,
        patient_name: maskForUser(node).patient_name,
        priority_level: node.priority_level,
        status: node.status,
      })),
    });
  });

  app.post('/api/appointments', requireAuth, (req: AuthenticatedRequest, res) => {
    const { patient_id, doctor_name, department, appointment_date, appointment_time, priority_level, symptoms } =
      req.body ?? {};

    if (
      typeof doctor_name !== 'string' ||
      typeof appointment_date !== 'string' ||
      typeof appointment_time !== 'string' ||
      typeof symptoms !== 'string' ||
      symptoms.trim().length < 3
    ) {
      res.status(400).json({ error: 'Doctor, date, time, and symptoms are required.' });
      return;
    }

    let resolvedPatientId = Number(patient_id);
    if (req.user!.role === 'user') {
      let ownPatient = db
        .prepare('SELECT id FROM patients WHERE user_id = ? LIMIT 1')
        .get(req.user!.id) as { id: number } | undefined;
      if (!ownPatient) {
        const info = db
          .prepare('INSERT INTO patients (patient_code, full_name, age, contact, blood_type, user_id) VALUES (?, ?, ?, ?, ?, ?)')
          .run(`PT-${200 + req.user!.id}`, req.user!.name, 28, req.user!.email, 'O+', req.user!.id);
        ownPatient = { id: Number(info.lastInsertRowid) };
      }
      resolvedPatientId = ownPatient.id;
    } else if (!Number.isInteger(resolvedPatientId)) {
      res.status(400).json({ error: 'Select a valid registered patient.' });
      return;
    }

    const safePrio: AppointmentPriority = priority_level === 'emergency' ? 'emergency' : 'normal';
    const safeDept = typeof department === 'string' && department.trim() ? department.trim().slice(0, 80) : 'General Medicine';

    const maxSeqRow = db.prepare('SELECT COALESCE(MAX(arrival_seq), 0) as maxSeq, COALESCE(MAX(id), 0) as maxId FROM appointments').get() as {
      maxSeq: number;
      maxId: number;
    };
    const nextSeq = maxSeqRow.maxSeq + 1;
    const queuePrefix = safePrio === 'emergency' ? 'E' : 'Q';
    const queueNumber = `${queuePrefix}-${String(maxSeqRow.maxId + 1).padStart(3, '0')}`;

    const tailAppt = db.prepare('SELECT id FROM appointments ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined;

    const info = db
      .prepare(
        `INSERT INTO appointments (queue_number, patient_id, booked_by_user_id, doctor_name, department, appointment_date, appointment_time, priority_level, status, symptoms, arrival_seq, estimated_wait_minutes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Waiting', ?, ?, 15)`
      )
      .run(
        queueNumber,
        resolvedPatientId,
        req.user!.id,
        doctor_name.trim().slice(0, 120),
        safeDept,
        appointment_date,
        appointment_time,
        safePrio,
        symptoms.trim().slice(0, 400),
        nextSeq
      );

    const newApptId = Number(info.lastInsertRowid);
    if (tailAppt) {
      db.prepare('UPDATE appointments SET next_appointment_id = ? WHERE id = ?').run(newApptId, tailAppt.id);
    }

    recalculateClinicWaitTimes();
    logActivity(
      req.user!.id,
      req.user!.name,
      'Appointment Booked',
      'Clinic Queue',
      `Booked queue ${queueNumber} (${safePrio}) with ${doctor_name.trim()}.`
    );

    const created = db
      .prepare(
        `SELECT a.*, p.full_name as patient_name, p.patient_code
         FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`
      )
      .get(newApptId);
    res.status(201).json(created);
  });

  app.post('/api/appointments/call-next', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
    const { emergencyHeap, regularQueue } = buildClinicQueues();

    let called: Appointment | null = null;
    let sourceAlgorithm = '';

    if (emergencyHeap.size() > 0) {
      called = emergencyHeap.extractMax()?.payload ?? null;
      sourceAlgorithm = 'Emergency Priority Queue (Max-Heap)';
    } else if (!regularQueue.isEmpty()) {
      called = regularQueue.dequeue();
      sourceAlgorithm = 'Regular Patient Queue (FIFO / FCFS)';
    }

    if (!called) {
      res.status(404).json({ error: 'No waiting patients in the clinic queue.' });
      return;
    }

    db.prepare("UPDATE appointments SET status = 'Called', estimated_wait_minutes = 0, updated_at = datetime('now') WHERE id = ?").run(
      called.id
    );
    recalculateClinicWaitTimes();
    logActivity(
      req.user!.id,
      req.user!.name,
      'Patient Called',
      'Clinic Queue',
      `Called ${called.queue_number} via ${sourceAlgorithm}.`
    );

    const updated = db
      .prepare(
        `SELECT a.*, p.full_name as patient_name, p.patient_code
         FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`
      )
      .get(called.id);

    res.json({
      calledAppointment: updated,
      algorithmUsed: sourceAlgorithm,
    });
  });

  app.patch('/api/appointments/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const apptId = Number(req.params.id);
    const { status } = req.body ?? {};
    if (!Number.isInteger(apptId) || !VALID_APPT_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid appointment ID or status.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId) as Appointment | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    if (req.user!.role === 'user') {
      if (existing.booked_by_user_id !== req.user!.id || status !== 'Cancelled' || existing.status !== 'Waiting') {
        res.status(403).json({ error: 'Patients may only cancel their own waiting appointments.' });
        return;
      }
    }

    db.prepare("UPDATE appointments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, apptId);
    recalculateClinicWaitTimes();
    logActivity(
      req.user!.id,
      req.user!.name,
      'Appointment Status Updated',
      'Clinic Queue',
      `Queue ${existing.queue_number} -> ${status}.`
    );

    const updated = db
      .prepare(
        `SELECT a.*, p.full_name as patient_name, p.patient_code
         FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`
      )
      .get(apptId);
    res.json(updated);
  });

  // --- REPORTS & ANALYTICS ---
  app.get('/api/reports', requireAuth, (_req, res) => {
    const tickets = fetchTicketsWithHistory();
    const tasks = db.prepare('SELECT * FROM project_tasks').all() as unknown as ProjectTask[];
    const projects = db
      .prepare(
        `SELECT p.*,
          (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id) as total_tasks,
          (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id AND pt.status = 'Completed') as completed_tasks,
          (SELECT COALESCE(SUM(pt.duration_hours), 0) FROM project_tasks pt WHERE pt.project_id = p.id) as total_hours
         FROM projects p`
      )
      .all();
    const appointments = db.prepare('SELECT * FROM appointments').all() as unknown as Appointment[];

    const schedulable: SchedulableTask[] = tasks.map((t, i) => ({
      id: t.id,
      title: t.title,
      durationHours: t.duration_hours,
      priority: t.priority,
      arrivalOrder: i + 1,
      status: t.status,
    }));
    const schedulerBenchmark =
      schedulable.length > 0
        ? compareAllSchedulers(schedulable, 4).map((r) => ({
            algorithm: r.algorithm,
            averageWaitingTime: r.averageWaitingTime,
            averageTurnaroundTime: r.averageTurnaroundTime,
            totalMakespanHours: r.totalMakespanHours,
          }))
        : [];

    const resolvedTickets = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed');
    const avgResolutionMinutes = resolvedTickets.length
      ? Math.round(resolvedTickets.reduce((s, t) => s + t.estimated_minutes, 0) / resolvedTickets.length)
      : 0;

    res.json({
      ticketReport: {
        total: tickets.length,
        resolved: resolvedTickets.length,
        resolutionRate: tickets.length ? Math.round((resolvedTickets.length / tickets.length) * 100) : 0,
        avgEstimatedMinutes: avgResolutionMinutes,
        byPriority: VALID_TICKET_PRIORITIES.map((p) => ({
          label: p,
          count: tickets.filter((t) => t.priority === p).length,
        })),
        byStatus: VALID_TICKET_STATUSES.map((s) => ({
          label: s,
          count: tickets.filter((t) => t.status === s).length,
        })),
      },
      taskReport: {
        total: tasks.length,
        completed: tasks.filter((t) => t.status === 'Completed').length,
        inProgress: tasks.filter((t) => t.status === 'In Progress').length,
        pending: tasks.filter((t) => t.status === 'Pending').length,
        completionRate: tasks.length
          ? Math.round((tasks.filter((t) => t.status === 'Completed').length / tasks.length) * 100)
          : 0,
        projects,
      },
      clinicReport: {
        totalAppointments: appointments.length,
        completed: appointments.filter((a) => a.status === 'Completed').length,
        emergencyCases: appointments.filter((a) => a.priority_level === 'emergency').length,
        regularCases: appointments.filter((a) => a.priority_level === 'normal').length,
        cancelled: appointments.filter((a) => a.status === 'Cancelled').length,
        avgWaitMinutes: appointments.length
          ? Math.round(appointments.reduce((s, a) => s + a.estimated_wait_minutes, 0) / appointments.length)
          : 0,
      },
      schedulerBenchmark,
    });
  });

  // --- SQL SCHEMA DOCS ENDPOINT ---
  app.get('/api/docs/schema/:dialect', requireAuth, (req, res) => {
    const dialect = req.params.dialect === 'mysql' ? 'schema_mysql.sql' : 'schema_sqlite.sql';
    const filePath = path.resolve(process.cwd(), 'database', dialect);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Schema file not found.' });
      return;
    }
    res.json({
      filename: dialect,
      content: fs.readFileSync(filePath, 'utf-8'),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlowGrid server running on http://localhost:${PORT}`);
  });
}

function ticketPriorityLabel(p: string): string {
  return p || 'Medium';
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
