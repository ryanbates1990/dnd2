import type { ReactNode } from 'react';

export const TOOL_TABS = ['edit', 'generate', 'queue', 'history'] as const;
export type ToolTab = (typeof TOOL_TABS)[number];

const LABEL: Record<ToolTab, string> = {
  edit: 'Edit',
  generate: 'Generate',
  queue: 'Queue',
  history: 'History',
};

interface Props {
  tab: ToolTab;
  onTab: (tab: ToolTab) => void;
  /** Number shown on the Queue tab: jobs waiting for a result. */
  waiting?: number;
  /** One body per tab; only the active one is rendered. */
  panels: Record<ToolTab, ReactNode>;
}

/** The right-hand tools: everything that changes things, one tab at a time. */
export function ToolsPanel({ tab, onTab, waiting = 0, panels }: Props) {
  return (
    <aside className="tools" aria-label="Tools">
      <div role="tablist" className="tabs">
        {TOOL_TABS.map((t) => (
          <button
            key={t}
            role="tab"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls="tool-panel"
            className={tab === t ? 'active' : ''}
            onClick={() => onTab(t)}
          >
            {LABEL[t]}
            {t === 'queue' && waiting > 0 && <span className="count">{waiting}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="tool-panel" aria-labelledby={`tab-${tab}`} className="tool-body">
        {panels[tab]}
      </div>
    </aside>
  );
}
