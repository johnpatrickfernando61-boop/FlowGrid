/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  FolderKanban,
  Headset,
  LayoutDashboard,
  LogOut,
  Menu,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, setApiToken } from './lib/api.ts';
import type { DashboardSummary, Project, SetupStatus, User } from './types/domain.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { HelpdeskView } from './components/HelpdeskView.tsx';
import { ProjectSchedulerView } from './components/ProjectSchedulerView.tsx';
import { ClinicQueueView } from './components/ClinicQueueView.tsx';
import { AlgorithmVisualizerView } from './components/AlgorithmVisualizerView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { UserManagementView } from './components/UserManagementView.tsx';

type NavKey = 'dashboard' | 'helpdesk' | 'projects' | 'clinic' | 'visualizer' | 'reports' | 'users';

export default function App() {
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [staffUsers, setStaffUsers] = useState<Array<{ id: number; name: string; role: string }>>([]);

  const fetchSetupStatus = async () => {
    try {
      const status = await apiRequest<SetupStatus>('/api/auth/setup-status');
      setSetupStatus(status);
    } catch {
      setSetupStatus({ hasAdmin: false, totalUsers: 0 });
    }
  };

  useEffect(() => {
    void fetchSetupStatus();
  }, []);

  const loadDashboardAndStaff = async (signedUser: User) => {
    setDashboardLoading(true);
    try {
      const [summary, projectList] = await Promise.all([
        apiRequest<DashboardSummary>('/api/dashboard'),
        apiRequest<Project[]>('/api/projects'),
      ]);
      setDashboardData(summary);
      setProjects(projectList);
      if (signedUser.role === 'admin' || signedUser.role === 'staff') {
        const directory = await apiRequest<Array<{ id: number; name: string; role: string }>>('/api/users');
        setStaffUsers(directory.filter((u) => u.role === 'admin' || u.role === 'staff'));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setApiToken(null);
        setUser(null);
        setDashboardData(null);
      }
    } finally {
      setDashboardLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadDashboardAndStaff(user);
    }
  }, [user]);

  const handleAuthenticated = (token: string, signedUser: User) => {
    setApiToken(token);
    setUser(signedUser);
    setActiveNav('dashboard');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // proceed with local session clear
    }
    setApiToken(null);
    setUser(null);
    setDashboardData(null);
    setProjects([]);
    await fetchSetupStatus();
  };

  if (!setupStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">Initializing FlowGrid...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        hasAdmin={setupStatus.hasAdmin}
        onAdminCreated={fetchSetupStatus}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const navItems: Array<{
    id: NavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'helpdesk', label: 'Helpdesk Tickets', icon: Headset },
    { id: 'projects', label: 'Project Scheduler', icon: FolderKanban },
    { id: 'clinic', label: 'Clinic Queue', icon: Stethoscope },
    { id: 'visualizer', label: 'Algorithm Lab', icon: Cpu },
    { id: 'reports', label: 'Reports & Schema', icon: BarChart3 },
    { id: 'users', label: 'User Management', icon: Users, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'admin');
  const activeTitle = visibleNav.find((n) => n.id === activeNav)?.label ?? 'Dashboard';

  const roleDisplay =
    user.role === 'admin'
      ? 'Administrator'
      : user.role === 'staff'
      ? 'Support & Clinic Staff'
      : 'User / Patient';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <Activity className="w-5 h-5 text-blue-700 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FlowGrid
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">{user.name}</div>
            <div className="text-xs text-slate-500 truncate">
              {roleDisplay} · {user.department}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-full bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-blue-700" />
                <span className="font-display text-lg font-bold text-slate-900">FlowGrid</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      activeNav === item.id ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">FlowGrid</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{activeTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">
              {user.name} · {roleDisplay}
            </span>
            {activeNav !== 'visualizer' && (
              <button
                type="button"
                onClick={() => setActiveNav('visualizer')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Algorithm Lab
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              currentUser={user}
              data={dashboardData}
              projects={projects}
              loading={dashboardLoading}
              onRefresh={() => loadDashboardAndStaff(user)}
              onNavigate={(tab) => setActiveNav(tab)}
            />
          )}
          {activeNav === 'helpdesk' && (
            <HelpdeskView
              currentUser={user}
              staffUsers={staffUsers}
              onDataChanged={() => void loadDashboardAndStaff(user)}
            />
          )}
          {activeNav === 'projects' && (
            <ProjectSchedulerView
              currentUser={user}
              staffUsers={staffUsers}
              onDataChanged={() => void loadDashboardAndStaff(user)}
            />
          )}
          {activeNav === 'clinic' && (
            <ClinicQueueView
              currentUser={user}
              onDataChanged={() => void loadDashboardAndStaff(user)}
            />
          )}
          {activeNav === 'visualizer' && <AlgorithmVisualizerView />}
          {activeNav === 'reports' && <ReportsView />}
          {activeNav === 'users' && user.role === 'admin' && (
            <UserManagementView
              currentUser={user}
              onDataChanged={() => void loadDashboardAndStaff(user)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
