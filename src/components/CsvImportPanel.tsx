import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Table,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api.ts';
import { parseAndValidateCsv } from '../lib/csvParser.ts';
import type {
  CsvImportHistoryItem,
  CsvImportTarget,
  ImportedRecord,
  Project,
} from '../types/domain.ts';
import { StatusLabel } from './StatusIndicator.tsx';

interface CsvImportPanelProps {
  history: CsvImportHistoryItem[];
  records: ImportedRecord[];
  projects: Project[];
  onImportSuccess: () => Promise<void> | void;
}

export const CsvImportPanel: React.FC<CsvImportPanelProps> = ({
  history,
  records,
  projects,
  onImportSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'upload' | 'history' | 'records'>('upload');
  const [targetType, setTargetType] = useState<CsvImportTarget>('records');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  const [filename, setFilename] = useState<string>('');
  const [rawContent, setRawContent] = useState<string>('');
  const [importing, setImporting] = useState(false);

  const [importError, setImportError] = useState<string | null>(null);
  const [serverRowErrors, setServerRowErrors] = useState<Array<{ rowNumber: number; errors: string[] }>>([]);
  const [importSuccess, setImportSuccess] = useState<{
    importedCount: number;
    errorCount: number;
    filename: string;
  } | null>(null);

  const preview = useMemo(() => {
    if (!rawContent) return null;
    return parseAndValidateCsv(rawContent, targetType);
  }, [rawContent, targetType]);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    setServerRowErrors([]);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setImportError('Invalid file type. Please choose a .csv file.');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setImportError('CSV file exceeds the 2 MB upload limit.');
      return;
    }

    const text = await file.text();
    setFilename(file.name);
    setRawContent(text);
  };

  const handleClearFile = () => {
    setFilename('');
    setRawContent('');
    setImportError(null);
    setImportSuccess(null);
    setServerRowErrors([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!rawContent || !filename) return;
    setImporting(true);
    setImportError(null);
    setImportSuccess(null);
    setServerRowErrors([]);

    try {
      const res = await apiRequest<{
        importRecord: CsvImportHistoryItem;
        importedCount: number;
        errorCount: number;
        rowErrors: Array<{ rowNumber: number; errors: string[] }>;
      }>('/api/imports/csv', {
        method: 'POST',
        body: JSON.stringify({
          filename,
          content: rawContent,
          targetType,
          projectId: targetType === 'tasks' && selectedProjectId ? Number(selectedProjectId) : undefined,
        }),
      });

      setImportSuccess({
        importedCount: res.importedCount,
        errorCount: res.errorCount,
        filename,
      });
      setServerRowErrors(res.rowErrors ?? []);
      setRawContent('');
      setFilename('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onImportSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setImportError(err.message);
        if (Array.isArray(err.data?.rowErrors)) {
          setServerRowErrors(err.data.rowErrors as Array<{ rowNumber: number; errors: string[] }>);
        }
      } else {
        setImportError('Failed to import CSV file.');
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">CSV Data Import &amp; History</h2>
            <p className="text-xs text-slate-500">
              Upload CSV files, preview detected headers, validate rows, and prevent duplicate imports
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'upload' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload &amp; Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Import History ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('records')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === 'records' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>Imported Records ({records.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {importError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            <span>{importError}</span>
          </div>
          <button type="button" onClick={() => setImportError(null)} className="text-red-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {importSuccess && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <div>
              <strong>{importSuccess.importedCount}</strong> record(s) imported successfully from{' '}
              <span className="font-mono">{importSuccess.filename}</span>
              {importSuccess.errorCount > 0 && (
                <span> · {importSuccess.errorCount} invalid or duplicate row(s) skipped</span>
              )}.
            </div>
          </div>
          <button type="button" onClick={() => setImportSuccess(null)} className="text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {serverRowErrors.length > 0 && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1 max-h-36 overflow-y-auto">
          <div className="font-semibold">Row Validation &amp; Duplicate Details:</div>
          {serverRowErrors.map((err, i) => (
            <div key={i} className="font-mono">
              Row {err.rowNumber}: {err.errors.join(' · ')}
            </div>
          ))}
        </div>
      )}

      {/* TAB 1: UPLOAD & PREVIEW */}
      {activeTab === 'upload' && (
        <div className="space-y-5">
          {/* Import Target & File Picker */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">Import Destination</label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as CsvImportTarget)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="records">Workflow Records (General Table)</option>
                <option value="tasks">Project Tasks (Updates Task Scheduler)</option>
                <option value="tickets">Helpdesk Tickets (Updates Priority Heap)</option>
              </select>
            </div>

            {targetType === 'tasks' && (
              <div className="lg:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Auto-create project from CSV filename</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={targetType === 'tasks' ? 'lg:col-span-4' : 'lg:col-span-8'}>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select CSV File</label>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
                />
                {filename && (
                  <button
                    type="button"
                    onClick={handleClearFile}
                    className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Expected Format Hint when no file is selected */}
          {!preview && (
            <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 space-y-1.5">
              <div className="font-semibold text-slate-800">Supported CSV Headers (auto-detected):</div>
              <p className="font-mono text-[11px] text-slate-600">
                title, description, category, priority (Critical/High/Medium/Low), status, assignee, start_date (YYYY-MM-DD), due_date (YYYY-MM-DD), duration_hours
              </p>
              <p className="text-slate-500">
                Choose any .csv file from your computer to inspect headers, preview parsed rows, and validate errors before saving to the database.
              </p>
            </div>
          )}

          {/* CSV Preview & Header Validation */}
          {preview && !preview.validFormat && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <strong>CSV Format Error:</strong> {preview.formatError}
            </div>
          )}

          {preview && preview.validFormat && (
            <div className="space-y-4">
              {/* Detected Headers & Summary */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Detected Column Headers ({preview.headers.length}) · <span className="font-mono">{filename}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {preview.headers.map((h) => (
                      <span
                        key={h}
                        className="text-[11px] font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-700"
                      >
                        {h} -&gt; {preview.detectedMapping[h]}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 text-xs tabular-nums">
                  <span>
                    Total: <strong className="font-mono text-slate-900">{preview.rows.length}</strong>
                  </span>
                  <span>
                    Valid: <strong className="font-mono text-emerald-700">{preview.validCount}</strong>
                  </span>
                  <span>
                    Invalid: <strong className="font-mono text-red-700">{preview.errorCount}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={importing || preview.validCount === 0}
                    onClick={handleConfirmImport}
                    className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    {importing ? 'Importing...' : `Import ${preview.validCount} Valid Record(s)`}
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-80">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Validation</th>
                      {preview.headers.map((h) => (
                        <th key={h} className="py-2.5 px-3 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.slice(0, 50).map((row) => (
                      <tr key={row.rowNumber} className={row.valid ? 'hover:bg-slate-50' : 'bg-red-50/60'}>
                        <td className="py-2 px-3 font-mono text-slate-500">#{row.rowNumber}</td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {row.valid ? (
                            <span className="text-emerald-700 font-medium">Valid</span>
                          ) : (
                            <span className="text-red-700 font-medium" title={row.errors.join(' · ')}>
                              Invalid: {row.errors[0]}
                            </span>
                          )}
                        </td>
                        {preview.headers.map((h) => (
                          <td key={h} className="py-2 px-3 text-slate-700 max-w-[200px] truncate">
                            {row.raw[h] || <span className="text-slate-300">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.rows.length > 50 && (
                <div className="text-xs text-slate-500">
                  Showing first 50 rows in preview; all {preview.rows.length} rows will be processed on import.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: IMPORT HISTORY */}
      {activeTab === 'history' && (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          {history.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No CSV imports recorded yet. Upload a CSV file to populate import history.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Filename</th>
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 px-4 text-right">Imported</th>
                  <th className="py-2.5 px-4 text-right">Errors</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Uploaded By</th>
                  <th className="py-2.5 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{item.filename}</td>
                    <td className="py-2.5 px-4 capitalize text-slate-600">{item.target_type}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                      {item.imported_count}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-red-700 tabular-nums">
                      {item.error_count}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusLabel value={item.status === 'Partial' ? 'In Progress' : item.status === 'Completed' ? 'Completed' : 'Cancelled'} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{item.uploaded_by_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">
                      {item.created_at}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 3: IMPORTED RECORDS */}
      {activeTab === 'records' && (
        <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-80">
          {records.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No imported CSV records saved in the database yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500 sticky top-0">
                <tr>
                  <th className="py-2.5 px-4">Title</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Assignee</th>
                  <th className="py-2.5 px-4 text-right">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{rec.title}</td>
                    <td className="py-2.5 px-4 text-slate-600">{rec.category}</td>
                    <td className="py-2.5 px-4">
                      <StatusLabel value={rec.priority} kind="priority" />
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusLabel value={rec.status} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{rec.assignee_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">
                      {rec.due_date || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
