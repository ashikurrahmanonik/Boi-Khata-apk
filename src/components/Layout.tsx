import React, { useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  FileBarChart2,
  History,
  LayoutDashboard,
  Menu,
  PlusCircle,
  Settings,
  Tag,
  X,
} from 'lucide-react';
import { AccountId, NavTab } from '../types';
import { ACCOUNT_LABELS, APP_NAME } from '../lib/defaults';
import { AccountSwitcher } from './AccountSwitcher';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeAccount: AccountId;
  onAccountChange: (account: AccountId) => void;
  needsBackupHint: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: NavTab.Dashboard, label: 'ড্যাশবোর্ড', shortLabel: 'হোম', icon: LayoutDashboard },
  { id: NavTab.AddSale, label: 'বিক্রয় যোগ করুন', shortLabel: 'বিক্রয়', icon: PlusCircle },
  { id: NavTab.History, label: 'বিক্রয়ের ইতিহাস', shortLabel: 'ইতিহাস', icon: History },
  { id: NavTab.Prices, label: 'বইয়ের মূল্য', shortLabel: 'মূল্য', icon: Tag },
  { id: NavTab.Reports, label: 'রিপোর্ট', shortLabel: 'রিপোর্ট', icon: FileBarChart2 },
  { id: NavTab.PriceList, label: 'মূল্য তালিকা', shortLabel: 'তালিকা', icon: ClipboardList },
  { id: NavTab.Settings, label: 'ব্যাকআপ ও সেটিংস', shortLabel: 'সেটিংস', icon: Settings },
];

const MOBILE_PRIMARY_TABS: NavTab[] = [
  NavTab.Dashboard,
  NavTab.AddSale,
  NavTab.History,
  NavTab.Prices,
];

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  activeAccount,
  onAccountChange,
  needsBackupHint,
  children,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const isMoreTabActive =
    activeTab === NavTab.Reports ||
    activeTab === NavTab.PriceList ||
    activeTab === NavTab.Settings;

  const handleNavClick = (id: NavTab) => {
    onSelectTab(id);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-clip bg-[#F6F7F8] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white border-r border-slate-200 no-print">
        <div className="px-5 pt-6 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-900 text-white flex items-center justify-center shrink-0">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-slate-900 truncate">
                {APP_NAME}
              </div>
              <div className="text-xs text-slate-500 truncate">বই বিক্রয় ও মূল্য হিসাব</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-[11px] font-medium text-slate-500 mb-1.5">সক্রিয় হিসাব</div>
            <AccountSwitcher activeAccount={activeAccount} onChange={onAccountChange} compact />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="মূল মেনু">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full min-h-[46px] flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-emerald-900/10 text-emerald-950'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 shrink-0 ${
                    isActive ? 'text-emerald-900' : 'text-slate-500'
                  }`}
                />
                <span className="truncate flex-1">{item.label}</span>
                {item.id === NavTab.Settings && needsBackupHint && (
                  <span className="text-[11px] font-medium text-amber-800 whitespace-nowrap shrink-0">
                    ব্যাকআপ
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-slate-100 text-xs text-slate-500">
          সক্রিয়: {ACCOUNT_LABELS[activeAccount].labelBn}
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 min-h-[52px] pt-safe bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2 min-w-0 py-2">
          <div className="h-7 w-7 rounded-md bg-emerald-900 text-white flex items-center justify-center shrink-0">
            <BookOpen className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold text-slate-900 truncate">
            {activeNav.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            onAccountChange(
              activeAccount === AccountId.Personal ? AccountId.Owner : AccountId.Personal
            )
          }
          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
            activeAccount === AccountId.Personal
              ? 'bg-emerald-900/10 text-emerald-950 border-emerald-900/20'
              : 'bg-slate-800 text-white border-slate-800'
          }`}
          title="হিসাব পরিবর্তন করতে ট্যাপ করুন"
        >
          {ACCOUNT_LABELS[activeAccount].labelBn}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full pb-[calc(76px+env(safe-area-inset-bottom,0px))] lg:pb-10">
        <div className="w-full max-w-[1280px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-5 lg:py-7 print:max-w-none print:p-0">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center no-print"
        aria-label="মোবাইল মেনু"
      >
        {MOBILE_PRIMARY_TABS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                isActive ? 'text-emerald-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-[19px] w-[19px] shrink-0" />
              <span className="text-[11px] font-medium leading-tight truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
            isMoreTabActive ? 'text-emerald-900' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <Menu className="h-[19px] w-[19px] shrink-0" />
          <span className="text-[11px] font-medium leading-tight">আরও</span>
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-end no-print"
          role="dialog"
          aria-modal="true"
          aria-label="আরও অপশন"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white border-t border-slate-200 p-4 pb-safe shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between px-1 pb-3 border-b border-slate-100">
              <div className="text-sm font-semibold text-slate-900">হিসাব ও অন্যান্য মেনু</div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="py-3 border-b border-slate-100">
              <div className="text-xs text-slate-500 mb-2">বিক্রয়ের হিসাব নির্বাচন করুন</div>
              <AccountSwitcher
                activeAccount={activeAccount}
                onChange={(acc) => {
                  onAccountChange(acc);
                  setMoreOpen(false);
                }}
                compact
              />
            </div>

            <div className="py-2 space-y-1">
              {[NavTab.Reports, NavTab.PriceList, NavTab.Settings].map((id) => {
                const item = NAV_ITEMS.find((n) => n.id === id)!;
                const Icon = item.icon;
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavClick(id)}
                    className={`w-full min-h-[48px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-emerald-900/10 text-emerald-950'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${isActive ? 'text-emerald-900' : 'text-slate-500'}`} />
                    <span className="flex-1 text-left">{item.label}</span>
                    {id === NavTab.Settings && needsBackupHint && (
                      <span className="text-xs font-medium text-amber-800 whitespace-nowrap">
                        ব্যাকআপ প্রয়োজন
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
