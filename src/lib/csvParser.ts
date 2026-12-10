import type { CsvImportTarget } from '../types/domain.ts';

export interface ParsedCsvRow {
  rowNumber: number; // 1-indexed data row (excluding header)
  raw: Record<string, string>;
  normalized: {
    recordKey: string;
    title: string;
    description: string;
    category: string;
    priority: 'Critical' | 'High' | 'Medium' | 'Low';
    status: string;
    assigneeName: string;
    startDate: string;
    dueDate: string;
    durationHours: number;
  };
  valid: boolean;
  errors: string[];
}

export interface CsvParseResult {
  validFormat: boolean;
  formatError?: string;
  headers: string[];
  detectedMapping: Record<string, string>;
  rows: ParsedCsvRow[];
  validCount: number;
  errorCount: number;
}

const VALID_PRIORITIES = new Map<string, 'Critical' | 'High' | 'Medium' | 'Low'>([
  ['critical', 'Critical'],
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
]);

const VALID_STATUSES = new Map<string, string>([
  ['pending', 'Pending'],
  ['open', 'Open'],
  ['in progress', 'In Progress'],
  ['in_progress', 'In Progress'],
  ['resolved', 'Resolved'],
  ['completed', 'Completed'],
  ['closed', 'Closed'],
]);

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s\-]+/g, '_');
}

function parseCsvMatrix(content: string): { matrix: string[][]; error?: string } {
  const cleaned = content.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    return { matrix: [], error: 'The uploaded CSV file is empty.' };
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        if (currentField.length > 0) {
          return { matrix: [], error: 'Malformed CSV quote encountered mid-field.' };
        }
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((c) => c !== '')) rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim());
        if (currentRow.some((c) => c !== '')) rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (inQuotes) {
    return { matrix: [], error: 'Malformed CSV: unclosed quoted string.' };
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((c) => c !== '')) {
    rows.push(currentRow);
  }

  return { matrix: rows };
}

function pickField(raw: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    for (const [k, v] of Object.entries(raw)) {
      if (normalizeHeader(k) === alias && v !== '') {
        return v;
      }
    }
  }
  return '';
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime());
}

export function parseAndValidateCsv(
  content: string,
  targetType: CsvImportTarget = 'records'
): CsvParseResult {
  const { matrix, error } = parseCsvMatrix(content);
  if (error) {
    return {
      validFormat: false,
      formatError: error,
      headers: [],
      detectedMapping: {},
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  if (matrix.length < 2) {
    return {
      validFormat: false,
      formatError: 'CSV must include a header row and at least one data row.',
      headers: matrix[0] ?? [],
      detectedMapping: {},
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  const headers = matrix[0].map((h) => h.trim()).filter(Boolean);
  if (headers.length === 0 || headers.length !== matrix[0].length) {
    return {
      validFormat: false,
      formatError: 'CSV header row contains blank column names.',
      headers,
      detectedMapping: {},
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  const headerSet = new Set(headers.map(normalizeHeader));
  if (headerSet.size !== headers.length) {
    return {
      validFormat: false,
      formatError: 'CSV header row contains duplicate column names.',
      headers,
      detectedMapping: {},
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  const detectedMapping: Record<string, string> = {};
  for (const h of headers) {
    const norm = normalizeHeader(h);
    if (['title', 'name', 'task', 'subject', 'item'].includes(norm)) detectedMapping[h] = 'Title';
    else if (['description', 'details', 'notes', 'summary'].includes(norm)) detectedMapping[h] = 'Description';
    else if (['priority', 'severity', 'urgency'].includes(norm)) detectedMapping[h] = 'Priority';
    else if (['status', 'state'].includes(norm)) detectedMapping[h] = 'Status';
    else if (['category', 'department', 'type', 'group'].includes(norm)) detectedMapping[h] = 'Category';
    else if (['assignee', 'assigned_to', 'owner'].includes(norm)) detectedMapping[h] = 'Assignee';
    else if (['due_date', 'deadline', 'date'].includes(norm)) detectedMapping[h] = 'Due Date';
    else if (['start_date'].includes(norm)) detectedMapping[h] = 'Start Date';
    else if (['duration_hours', 'hours', 'duration'].includes(norm)) detectedMapping[h] = 'Duration (h)';
    else if (['code', 'id', 'record_id', 'key'].includes(norm)) detectedMapping[h] = 'Record Key';
    else detectedMapping[h] = 'Extra Metadata';
  }

  const today = new Date().toISOString().slice(0, 10);
  const seenKeys = new Set<string>();
  const parsedRows: ParsedCsvRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const values = matrix[r];
    const rowErrors: string[] = [];

    if (values.length !== headers.length) {
      rowErrors.push(`Column count mismatch (${values.length} found, ${headers.length} expected).`);
    }

    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      raw[h] = (values[idx] ?? '').trim();
    });

    const explicitTitle = pickField(raw, ['title', 'name', 'task', 'subject', 'item']);
    const title = explicitTitle || raw[headers[0]] || '';
    if (!title || title.length < 2 || title.length > 200) {
      rowErrors.push('Missing or invalid title/name (must be 2-200 characters).');
    }

    const rawPriority = pickField(raw, ['priority', 'severity', 'urgency']);
    let priority: 'Critical' | 'High' | 'Medium' | 'Low' = 'Medium';
    if (rawPriority) {
      const mapped = VALID_PRIORITIES.get(rawPriority.toLowerCase());
      if (!mapped) {
        rowErrors.push(`Invalid priority "${rawPriority}" (use Critical, High, Medium, or Low).`);
      } else {
        priority = mapped;
      }
    }

    const rawStatus = pickField(raw, ['status', 'state']);
    let status = targetType === 'tickets' ? 'Open' : 'Pending';
    if (rawStatus) {
      const mapped = VALID_STATUSES.get(rawStatus.toLowerCase());
      if (!mapped) {
        rowErrors.push(`Invalid status "${rawStatus}".`);
      } else {
        status = mapped;
      }
    }

    const rawDue = pickField(raw, ['due_date', 'deadline', 'date']);
    if (rawDue && !isIsoDate(rawDue)) {
      rowErrors.push(`Invalid due date "${rawDue}" (expected YYYY-MM-DD).`);
    }

    const rawStart = pickField(raw, ['start_date']);
    if (rawStart && !isIsoDate(rawStart)) {
      rowErrors.push(`Invalid start date "${rawStart}" (expected YYYY-MM-DD).`);
    }

    if (rawStart && rawDue && rawDue < rawStart) {
      rowErrors.push(`Deadline (${rawDue}) cannot be earlier than start date (${rawStart}).`);
    }

    const rawDuration = pickField(raw, ['duration_hours', 'hours', 'duration']);
    let durationHours = 4;
    if (rawDuration) {
      const num = Number(rawDuration);
      if (!Number.isFinite(num) || num < 1 || num > 500) {
        rowErrors.push(`Invalid duration "${rawDuration}" (must be 1-500 hours).`);
      } else {
        durationHours = Math.round(num);
      }
    }

    const category = pickField(raw, ['category', 'department', 'type', 'group']) || 'General';
    const description = pickField(raw, ['description', 'details', 'notes', 'summary']) || `Imported from CSV (${category})`;
    const assigneeName = pickField(raw, ['assignee', 'assigned_to', 'owner']) || 'Unassigned';
    const codeKey = pickField(raw, ['code', 'id', 'record_id', 'key']);
    const recordKey = `${targetType}:${(codeKey || `${title}|${category}|${rawDue || ''}`).toLowerCase()}`;

    if (title && seenKeys.has(recordKey)) {
      rowErrors.push('Duplicate record within the same CSV file.');
    }
    if (title) {
      seenKeys.add(recordKey);
    }

    parsedRows.push({
      rowNumber: r,
      raw,
      normalized: {
        recordKey,
        title,
        description,
        category,
        priority,
        status,
        assigneeName,
        startDate: rawStart || today,
        dueDate: rawDue || today,
        durationHours,
      },
      valid: rowErrors.length === 0,
      errors: rowErrors,
    });
  }

  const validCount = parsedRows.filter((row) => row.valid).length;
  return {
    validFormat: true,
    headers,
    detectedMapping,
    rows: parsedRows,
    validCount,
    errorCount: parsedRows.length - validCount,
  };
}
