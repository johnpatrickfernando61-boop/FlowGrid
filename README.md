# FlowGrid — Task & Workflow Management System

A full-stack Task & Workflow Management System starting from a clean empty database with first-administrator onboarding, authenticated access, CSV data import, and practical Data Structures & Algorithms modules.

## First-Run Setup & Authentication

- The database starts **completely empty** with no pre-seeded users, tickets, projects, tasks, or clinic records.
- On initial launch, FlowGrid displays the **Create Admin Account** screen.
- Once the first Administrator account is created, the user is redirected to the **Sign In** page and public admin registration is permanently disabled.
- Administrators can create and manage additional Staff and User accounts inside **User Management**.

## Admin Dashboard & CSV Import

- Live statistics: **Total Users**, **Total Tasks**, **Total Projects**, **Imported Records**, **Recent Activities**, and **CSV Import History**.
- Upload `.csv` files directly from your computer with automatic header detection, row-by-row format validation, pre-import preview, duplicate file/row prevention, and database persistence.

## Data Structures & Algorithms Implemented

1. **Binary Max-Heap Priority Queue (`src/dsa/priorityQueue.ts`)**
2. **FIFO Queue (`src/dsa/queue.ts`)**
3. **Singly Linked List (`src/dsa/linkedList.ts`)**
4. **Directed Graph, Topological Sort & 3-Color DFS Cycle Detection (`src/dsa/graph.ts`)**
5. **Scheduling Algorithms: FCFS, SJF, Priority, Round Robin (`src/dsa/scheduling.ts`)**

## Running

```bash
npm install
npm run dev
```
