import { useState, type ReactElement } from 'react';
import { BookOpen, FileSpreadsheet, FolderKanban } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { DeckWordManagerTab } from '../components/DeckWordManagerTab';
import { FileImportTab } from '../components/FileImportTab';
import { SuggestedDecksTab } from '../components/SuggestedDecksTab';

type VocabTabId = 'import' | 'suggested' | 'manager';

const TABS: { id: VocabTabId; label: string; icon: typeof FileSpreadsheet }[] = [
  { id: 'import', label: 'Import từ file', icon: FileSpreadsheet },
  { id: 'suggested', label: 'Kho từ gợi ý HSK', icon: BookOpen },
  { id: 'manager', label: 'Quản lý bộ từ & từ vựng', icon: FolderKanban },
];

export function VocabImportPage(): ReactElement {
  const [activeTab, setActiveTab] = useState<VocabTabId>('suggested');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Kho từ & Import dữ liệu
        </h1>
        <p className="text-sm text-muted-foreground">
          Nhập từ vựng từ CSV/Excel/JSON, cài nhanh bộ HSK có sẵn hoặc quản lý danh sách từ.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-muted/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'import' && <FileImportTab />}
      {activeTab === 'suggested' && <SuggestedDecksTab />}
      {activeTab === 'manager' && <DeckWordManagerTab />}
    </div>
  );
}
