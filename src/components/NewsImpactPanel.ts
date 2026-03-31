import { Panel } from './Panel';
import type { NewsImpactScore, ImpactDirection, ImpactMagnitude } from '@/services/news-impact';
import { escapeHtml, sanitizeUrl } from '@/utils/sanitize';

type FilterTab = 'all' | 'bullish' | 'bearish' | 'high-impact';

function timeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function directionBadge(dir: ImpactDirection): string {
  const map: Record<ImpactDirection, [string, string, string]> = {
    bullish: ['🟢', '#00c48c', 'rgba(0,196,140,0.12)'],
    bearish: ['🔴', '#ff4757', 'rgba(255,71,87,0.12)'],
    neutral: ['🟡', '#ffa502', 'rgba(255,165,2,0.12)'],
  };
  const [icon, color, bg] = map[dir];
  return `<span style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border-radius:3px;font-size:10px;font-weight:700;background:${bg};color:${color}">${icon} ${dir.toUpperCase()}</span>`;
}

function magnitudeBadge(mag: ImpactMagnitude): string {
  const colors: Record<ImpactMagnitude, string> = {
    critical: '#ff4757',
    high: '#ffa502',
    medium: '#3d7fff',
    low: '#a0a0a0',
    none: '#666',
  };
  return `<span style="padding:2px 6px;border-radius:3px;font-size:10px;font-weight:600;background:rgba(255,255,255,0.06);color:${colors[mag]}">${mag.toUpperCase()}</span>`;
}

function horizonBadge(horizon: string): string {
  const label = horizon.charAt(0).toUpperCase() + horizon.slice(1);
  return `<span style="padding:2px 6px;border-radius:3px;font-size:10px;background:rgba(255,255,255,0.04);color:var(--text-dim)">${escapeHtml(label)}</span>`;
}

function symbolChip(sym: string): string {
  return `<span style="padding:1px 5px;border-radius:3px;font-size:10px;font-weight:600;background:rgba(61,127,255,0.12);color:#3d7fff">${escapeHtml(sym)}</span>`;
}

function renderArticle(item: NewsImpactScore): string {
  const safeUrl = item.url ? sanitizeUrl(item.url) : null;
  const headlineHtml = safeUrl
    ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">${escapeHtml(item.headline)}</a>`
    : escapeHtml(item.headline);

  const symbolsHtml = item.affectedSymbols.length > 0
    ? `<div style="display:flex;gap:3px;flex-wrap:wrap;margin-top:4px">${item.affectedSymbols.map(symbolChip).join('')}</div>`
    : '';

  const leadBadge = item.leadGenerated
    ? `<span style="padding:2px 6px;border-radius:3px;font-size:10px;font-weight:700;background:rgba(255,165,2,0.15);color:#ffa502">TRADE LEAD</span>`
    : '';

  return `<div style="padding:10px 0;border-bottom:1px solid var(--border)">
  <div style="font-size:12px;font-weight:600;line-height:1.4;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
    ${headlineHtml}
  </div>
  <div style="font-size:10px;color:var(--text-dim);margin-bottom:6px">${escapeHtml(item.source || 'Unknown')} · ${timeAgo(item.publishedAt)}</div>
  <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px">
    ${directionBadge(item.direction)}
    ${magnitudeBadge(item.magnitude)}
    ${horizonBadge(item.horizon)}
    ${leadBadge}
  </div>
  ${symbolsHtml}
  ${item.summary ? `<div style="font-size:11px;color:var(--text-dim);margin-top:4px">${escapeHtml(item.summary)}</div>` : ''}
</div>`;
}

export class NewsImpactPanel extends Panel {
  private activeTab: FilterTab = 'all';
  private allScored: NewsImpactScore[] = [];

  constructor() {
    super({
      id: 'news-impact',
      title: 'News Impact Intelligence',
      showCount: true,
    });
    this.renderTabs();
  }

  private renderTabs(): void {
    // Inject tab bar above content by appending to panel element
    const tabBar = document.createElement('div');
    tabBar.className = 'news-impact-tabs';
    tabBar.style.cssText = 'display:flex;gap:2px;padding:6px 10px 0;border-bottom:1px solid var(--border);flex-shrink:0';

    const tabs: { id: FilterTab; label: string }[] = [
      { id: 'all', label: 'ALL' },
      { id: 'bullish', label: 'BULLISH' },
      { id: 'bearish', label: 'BEARISH' },
      { id: 'high-impact', label: 'HIGH IMPACT' },
    ];

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.dataset.tab = tab.id;
      btn.textContent = tab.label;
      btn.style.cssText = 'padding:4px 8px;border:none;border-radius:4px 4px 0 0;font-size:10px;font-weight:600;cursor:pointer;transition:background 0.15s,color 0.15s;letter-spacing:0.04em';
      this.applyTabStyle(btn, tab.id === this.activeTab);
      btn.addEventListener('click', () => {
        this.activeTab = tab.id;
        this.updateTabStyles(tabBar);
        this.renderList();
      });
      tabBar.appendChild(btn);
    }

    // Insert after header
    this.element.insertBefore(tabBar, this.content);
  }

  private applyTabStyle(btn: HTMLButtonElement, active: boolean): void {
    if (active) {
      btn.style.background = 'rgba(61,127,255,0.18)';
      btn.style.color = '#3d7fff';
    } else {
      btn.style.background = 'transparent';
      btn.style.color = 'var(--text-dim)';
    }
  }

  private updateTabStyles(tabBar: HTMLElement): void {
    tabBar.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((btn) => {
      const isActive = btn.dataset.tab === this.activeTab;
      this.applyTabStyle(btn, isActive);
    });
  }

  private filterArticles(): NewsImpactScore[] {
    switch (this.activeTab) {
      case 'bullish':
        return this.allScored.filter((a) => a.direction === 'bullish');
      case 'bearish':
        return this.allScored.filter((a) => a.direction === 'bearish');
      case 'high-impact':
        return this.allScored.filter((a) => a.magnitude === 'high' || a.magnitude === 'critical');
      default:
        return this.allScored;
    }
  }

  private renderList(): void {
    const filtered = this.filterArticles();

    if (filtered.length === 0) {
      this.setContent(`
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 16px;gap:8px;text-align:center">
          <div style="font-size:20px;opacity:0.4">📡</div>
          <div style="font-size:12px;color:var(--text-dim)">Monitoring live news for India market signals...</div>
        </div>
      `);
      return;
    }

    const html = `<div style="padding:0 10px">${filtered.map(renderArticle).join('')}</div>`;
    this.setContent(html);
    this.setCount(filtered.length);
  }

  public renderArticles(scored: NewsImpactScore[]): void {
    this.allScored = Array.isArray(scored) ? scored : [];
    const relevantCount = this.allScored.filter((a) => a.relevanceScore > 30).length;
    this.setCount(relevantCount);
    this.setDataBadge('live', `${relevantCount} signals`);
    this.resetRetryBackoff();
    this.renderList();
  }
}
