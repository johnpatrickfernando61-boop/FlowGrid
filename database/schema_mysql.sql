-- FlowGrid Task & Workflow Management System
-- MySQL 8.0+ Compatible Database Schema (Empty System Bootstrap)

CREATE DATABASE IF NOT EXISTS flowgrid_workflow;
USE flowgrid_workflow;

-- 1. Users & Role-Based Access Control
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'staff', 'user') NOT NULL DEFAULT 'user',
  department VARCHAR(100) DEFAULT 'General',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Module 1: Helpdesk Ticket Management
CREATE TABLE IF NOT EXISTS tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  priority ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL DEFAULT 'Medium',
  status ENUM('Open', 'In Progress', 'Resolved', 'Closed') NOT NULL DEFAULT 'Open',
  category VARCHAR(80) NOT NULL DEFAULT 'Software',
  submitted_by INT NOT NULL,
  assigned_to INT NULL,
  estimated_minutes INT NOT NULL DEFAULT 60,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_submitter FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ticket_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_tickets_priority_status (priority, status)
);

CREATE TABLE IF NOT EXISTS ticket_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  prev_node_id INT NULL,
  action VARCHAR(100) NOT NULL,
  details TEXT NOT NULL,
  actor_id INT NULL,
  actor_name VARCHAR(120) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_history_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_prev FOREIGN KEY (prev_node_id) REFERENCES ticket_history(id) ON DELETE SET NULL
);

-- 3. Module 2: Project Task Scheduler
CREATE TABLE IF NOT EXISTS projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  owner_id INT NOT NULL,
  start_date DATE NOT NULL,
  deadline DATE NOT NULL,
  status ENUM('Active', 'Completed', 'On Hold') NOT NULL DEFAULT 'Active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  assigned_to INT NULL,
  priority ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL DEFAULT 'Medium',
  duration_hours INT NOT NULL DEFAULT 4,
  start_date DATE NOT NULL,
  deadline DATE NOT NULL,
  status ENUM('Pending', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
  seq_order INT NOT NULL DEFAULT 1,
  next_task_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_task_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_task_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS task_dependencies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  task_id INT NOT NULL,
  depends_on_task_id INT NOT NULL,
  UNIQUE KEY uq_task_dep (task_id, depends_on_task_id),
  CONSTRAINT fk_dep_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_dep_task FOREIGN KEY (task_id) REFERENCES project_tasks(id) ON DELETE CASCADE,
  CONSTRAINT fk_dep_parent FOREIGN KEY (depends_on_task_id) REFERENCES project_tasks(id) ON DELETE CASCADE
);

-- 4. Module 3: Clinic Appointment Queue Management
CREATE TABLE IF NOT EXISTS patients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  age INT NOT NULL,
  contact VARCHAR(60) NOT NULL,
  blood_type VARCHAR(10) DEFAULT 'O+',
  user_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_patient_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  queue_number VARCHAR(24) NOT NULL,
  patient_id INT NOT NULL,
  booked_by_user_id INT NULL,
  doctor_name VARCHAR(120) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'General Medicine',
  appointment_date DATE NOT NULL,
  appointment_time VARCHAR(16) NOT NULL,
  priority_level ENUM('normal', 'emergency') NOT NULL DEFAULT 'normal',
  status ENUM('Waiting', 'Called', 'In Consultation', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Waiting',
  symptoms TEXT NOT NULL,
  arrival_seq INT NOT NULL,
  estimated_wait_minutes INT NOT NULL DEFAULT 15,
  next_appointment_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_appt_booker FOREIGN KEY (booked_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 5. System Activity Logs & CSV Import Tracking
CREATE TABLE IF NOT EXISTS activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_id INT NULL,
  actor_name VARCHAR(120) NOT NULL,
  action VARCHAR(120) NOT NULL,
  module VARCHAR(80) NOT NULL,
  details TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS csv_imports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  file_hash VARCHAR(64) NOT NULL,
  target_type ENUM('records', 'tasks', 'tickets') NOT NULL DEFAULT 'records',
  total_rows INT NOT NULL DEFAULT 0,
  imported_count INT NOT NULL DEFAULT 0,
  error_count INT NOT NULL DEFAULT 0,
  status ENUM('Completed', 'Partial', 'Failed') NOT NULL DEFAULT 'Completed',
  uploaded_by INT NULL,
  uploaded_by_name VARCHAR(120) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_csv_file_target (file_hash, target_type),
  CONSTRAINT fk_csv_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS imported_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  import_id INT NOT NULL,
  record_key VARCHAR(128) NOT NULL UNIQUE,
  target_type VARCHAR(32) NOT NULL,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'General',
  priority VARCHAR(32) NOT NULL DEFAULT 'Medium',
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  assignee_name VARCHAR(120) NOT NULL DEFAULT 'Unassigned',
  due_date VARCHAR(32) NULL,
  raw_data_json JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_imported_batch FOREIGN KEY (import_id) REFERENCES csv_imports(id) ON DELETE CASCADE
);
