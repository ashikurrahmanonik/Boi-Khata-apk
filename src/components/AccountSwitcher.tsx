import React from 'react';
import { AccountId } from '../types';
import { ACCOUNT_LABELS } from '../lib/defaults';

interface AccountSwitcherProps {
  activeAccount: AccountId;
  onChange: (account: AccountId) => void;
  compact?: boolean;
}

export const AccountSwitcher: React.FC<AccountSwitcherProps> = ({
  activeAccount,
  onChange,
  compact = false,
}) => {
  return (
    <div
      className={`inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80 ${
        compact ? 'w-full' : ''
      }`}
      role="group"
      aria-label="হিসাব নির্বাচন করুন"
    >
      {[AccountId.Personal, AccountId.Owner].map((acc) => {
        const isActive = activeAccount === acc;
        return (
          <button
            key={acc}
            type="button"
            onClick={() => onChange(acc)}
            className={`${
              compact ? 'flex-1 min-h-[40px] px-2 text-xs' : 'min-h-[38px] px-3 text-xs'
            } font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              isActive
                ? acc === AccountId.Personal
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {ACCOUNT_LABELS[acc].labelBn}
          </button>
        );
      })}
    </div>
  );
};
