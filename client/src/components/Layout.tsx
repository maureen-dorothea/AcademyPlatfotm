import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  ShieldCheck,
  RefreshCw,
  FileSignature,
  Users,
  UserCheck,
  Briefcase,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateId, roleLabelId } from '../lib/helpers';
import { ForcedPasswordModal } from './ForcedPasswordModal';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: string[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Operasional',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/ratt', label: 'RATT & Hari-H', icon: CalendarDays },
      { to: '/evaluations', label: 'Evaluasi & TEI', icon: ClipboardCheck },
    ],
  },
  {
    title: 'Kepatuhan & SAP',
    items: [
      { to: '/atc', label: 'ATC & Ekspor SAP', icon: FileSpreadsheet },
      { to: '/compliance', label: 'Matriks Sertifikasi', icon: ShieldCheck },
      { to: '/retraining', label: 'Retraining', icon: RefreshCw },
      { to: '/bonds', label: 'Ikatan Dinas', icon: Briefcase },
    ],
  },
  {
    title: 'Tata Kelola',
    items: [
      { to: '/approvals', label: 'Approval & TTD Digital', icon: FileSignature },
      { to: '/employees', label: 'Master Karyawan', icon: Users },
      {
        to: '/admin/delegations',
        label: 'Delegasi & Pengguna',
        icon: UserCheck,
        roles: ['superadmin', 'seksi_admin', 'ka_seksi'],
      },
    ],
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, activeDelegations, allowedSections, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const scopeLabel = allowedSections.includes('*')
    ? 'Lingkup: Seluruh Pabrik'
    : `Lingkup: ${allowedSections.join(', ') || user?.section || '-'}`;

  const renderNav = () => (
    <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-4" aria-label="Navigasi utama">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter(
          (item) => !item.roles || (user && item.roles.includes(user.role))
        );
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.title}>
            <div className="mb-2 px-3 text-xs font-medium text-[#F1F5F9]/70">{group.title}</div>
            <div className="space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex min-h-[44px] items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#2E6F40] text-[#FFFFFF]'
                          : 'text-[#F1F5F9] hover:bg-[#1E293B]'
                      }`
                    }
                  >
                    <Icon size={18} strokeWidth={1.5} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F1F5F9] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-[#334155] text-[#FFFFFF] lg:flex">
        <div className="border-b border-[#1E293B] px-5 py-4">
          <div className="text-base font-semibold tracking-tight text-[#FFFFFF]">PT. IKPP Tbk.</div>
          <div className="mt-0.5 font-mono text-xs text-[#F1F5F9]/80">T&amp;D SOP DR/OP/02</div>
        </div>
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0F172A]/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 flex w-64 flex-col bg-[#334155] text-[#FFFFFF]">
            <div className="flex items-center justify-between border-b border-[#1E293B] px-5 py-4">
              <div>
                <div className="text-base font-semibold text-[#FFFFFF]">PT. IKPP Tbk.</div>
                <div className="font-mono text-xs text-[#F1F5F9]/80">T&amp;D SOP DR/OP/02</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-[#FFFFFF] hover:bg-[#1E293B]"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>
            {renderNav()}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[56px] flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-[#FFFFFF] px-4 py-2 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-slate-300 text-[#0F172A] lg:hidden"
            >
              <Menu size={18} strokeWidth={1.5} />
            </button>
            <span className="rounded-md border border-slate-300 bg-[#F1F5F9] px-2.5 py-1 text-xs font-medium text-[#334155]">
              {scopeLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {user && (
              <div className="text-right text-sm">
                <div className="font-medium text-[#0F172A]">
                  {user.full_name}{' '}
                  <span className="font-mono text-xs text-[#334155] tabular-nums">({user.nik})</span>
                </div>
                <div className="text-xs text-[#334155]">
                  {roleLabelId(user.role)} &middot; {user.section}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <LogOut size={16} strokeWidth={1.5} />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        {/* Active Delegation Banner */}
        {activeDelegations.length > 0 && (
          <div className="border-b border-[#B45309] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#B45309] lg:px-6">
            {activeDelegations.map((d) => (
              <div key={d.id} className="tabular-nums">
                Anda bertindak sebagai delegasi untuk{' '}
                <span className="font-mono font-semibold">{d.delegator_nik}</span> (Seksi {d.section})
                s/d {formatDateId(d.valid_until)}
              </div>
            ))}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1520px] flex-1 p-4 lg:p-6">{children}</main>
      </div>

      <ForcedPasswordModal />
    </div>
  );
}
