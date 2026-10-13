import { DlcStoreManager, DesignTokensInjector } from '@blocko/ui';
import { CalendarExporter } from '@blocko/core';
import { BUILTIN_SKINS } from '../adapters/builtin-skins';
import { CalendarAppContext } from './calendar-state';
import { STORAGE_KEY } from './event-store';

export function applySkinCssOverride(cssOverride?: string) {
  let styleEl = document.getElementById('blocko-skin-css') as HTMLStyleElement;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'blocko-skin-css';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssOverride || '';
}

export function initSkinStoreAndSettings(
  ctx: CalendarAppContext,
  onSkinOrDataChanged: () => void
) {
  const dlcManager = new DlcStoreManager(BUILTIN_SKINS, navigator.onLine);
  const tokensInjector = new DesignTokensInjector();

  const SKIN_STORAGE_KEY = 'blocko_active_skin_id';
  const savedSkinId = localStorage.getItem(SKIN_STORAGE_KEY) || 'default-light';
  const initialSkin = BUILTIN_SKINS.find((s) => s.id === savedSkinId) || BUILTIN_SKINS[0]!;
  ctx.activeSkinId = initialSkin.id;
  dlcManager.setActiveSkin(initialSkin.id);
  tokensInjector.applyTokens(initialSkin.tokens);
  applySkinCssOverride(initialSkin.manifest?.css_override);
  document.documentElement.setAttribute('data-skin', initialSkin.id);
  document.documentElement.setAttribute('data-theme', initialSkin.id === 'cyber-dark' ? 'dark' : 'light');

  const skinStoreModal = document.getElementById('skin-store-modal') as HTMLElement;
  const skinStoreGrid = document.getElementById('skin-store-grid') as HTMLElement;
  const settingsModal = document.getElementById('settings-modal') as HTMLElement;

  function renderSkinStoreGrid() {
    if (!skinStoreGrid) return;
    skinStoreGrid.innerHTML = '';
    const { available, notice } = dlcManager.getDisplaySkins();

    if (notice) {
      const noticeBanner = document.createElement('div');
      noticeBanner.className = 'skin-store-banner';
      noticeBanner.style.background = '#fef3c7';
      noticeBanner.style.color = '#92400e';
      noticeBanner.innerHTML = `<strong>离线提示</strong><p>${notice}</p>`;
      skinStoreGrid.appendChild(noticeBanner);
    }

    const currentState = dlcManager.getState();

    // 从本地存储同步已下载皮肤列表
    const DOWNLOADED_SKINS_KEY = 'blocko_downloaded_skin_ids';
    const downloadedIds = new Set<string>(
      JSON.parse(localStorage.getItem(DOWNLOADED_SKINS_KEY) || '[]')
    );
    downloadedIds.forEach((id) => dlcManager.markDownloaded(id));

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const isDownloaded = skin.isDownloaded || downloadedIds.has(skin.id);
      const card = document.createElement('div');
      card.className = `skin-card ${isApplied ? 'active-skin' : ''}`;

      card.innerHTML = `
        <div class="skin-preview-wrap">
          <img class="skin-preview-img" alt="${skin.name}" />
        </div>
        <div class="skin-card-info">
          <div class="skin-card-title">
            <span>${skin.name}</span>
            ${isApplied ? '<span class="skin-badge-applied">当前装配</span>' : ''}
            ${!isDownloaded ? '<span class="skin-badge-cloud" style="font-size: 11px; background: rgba(99, 102, 241, 0.15); color: #818cf8; padding: 2px 6px; border-radius: 4px; margin-left: 6px;">云端 DLC</span>' : ''}
          </div>
          <div class="skin-card-desc">${skin.description}</div>
          <div class="skin-card-author">作者: ${skin.author} · v${skin.version} · 拓扑: ${skin.manifest?.views?.month?.topology?.type || 'linear_grid'}</div>
        </div>
        <div class="skin-card-actions">
          ${
            !isDownloaded
              ? `<button class="btn btn-secondary btn-download-skin" style="flex: 1;">
                   <span class="btn-text">点击下载</span>
                 </button>`
              : `<button class="btn btn-primary btn-apply-skin" style="flex: 1;" ${isApplied ? 'disabled' : ''}>
                   ${isApplied ? '已生效' : '装配皮肤'}
                 </button>`
          }
        </div>
      `;

      const previewImg = card.querySelector('.skin-preview-img') as HTMLImageElement;
      if (previewImg) {
        previewImg.src = skin.thumbnail;
      }

      const downloadBtn = card.querySelector('.btn-download-skin') as HTMLButtonElement;
      downloadBtn?.addEventListener('click', async () => {
        downloadBtn.disabled = true;
        const btnText = downloadBtn.querySelector('.btn-text');
        if (btnText) btnText.textContent = '下载中...';

        try {
          // 模拟或真实向服务器发起下载请求
          await new Promise((resolve) => setTimeout(resolve, 600));
          dlcManager.markDownloaded(skin.id);
          downloadedIds.add(skin.id);
          localStorage.setItem(DOWNLOADED_SKINS_KEY, JSON.stringify(Array.from(downloadedIds)));
          renderSkinStoreGrid();
        } catch (e) {
          downloadBtn.disabled = false;
          if (btnText) btnText.textContent = '重试下载';
          alert('皮肤下载失败，请检查网络连接');
        }
      });

      const applyBtn = card.querySelector('.btn-apply-skin') as HTMLButtonElement;
      applyBtn?.addEventListener('click', () => {
        tokensInjector.clearTokens();
        tokensInjector.applyTokens(skin.tokens);
        applySkinCssOverride(skin.manifest?.css_override);
        dlcManager.setActiveSkin(skin.id);
        ctx.activeSkinId = skin.id;
        localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
        document.documentElement.setAttribute('data-skin', skin.id);
        document.documentElement.setAttribute('data-theme', (skin.id === 'cyber-dark' || skin.id === 'astrolabe-compass') ? 'dark' : 'light');
        renderSkinStoreGrid();
        onSkinOrDataChanged();
      });

      skinStoreGrid.appendChild(card);
    });
  }

  document.getElementById('btn-skin-store')?.addEventListener('click', () => {
    dlcManager.setOnline(navigator.onLine);
    renderSkinStoreGrid();
    if (skinStoreModal) skinStoreModal.style.display = 'flex';
  });

  document.getElementById('btn-skin-modal-close')?.addEventListener('click', () => {
    if (skinStoreModal) skinStoreModal.style.display = 'none';
  });

  skinStoreModal?.addEventListener('click', (e) => {
    if (e.target === skinStoreModal) {
      skinStoreModal.style.display = 'none';
    }
  });

  document.getElementById('btn-settings')?.addEventListener('click', () => {
    if (settingsModal) settingsModal.style.display = 'flex';
  });

  document.getElementById('btn-settings-modal-close')?.addEventListener('click', () => {
    if (settingsModal) settingsModal.style.display = 'none';
  });

  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      settingsModal.style.display = 'none';
    }
  });

  document.getElementById('btn-export-ics')?.addEventListener('click', () => {
    const icsContent = CalendarExporter.exportToIcs(ctx.events);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-calendar-${new Date().toISOString().split('T')[0]}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const jsonContent = CalendarExporter.exportToJson({ events: ctx.events });
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-events-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-wipe-data')?.addEventListener('click', () => {
    const confirmed = confirm('确定要物理擦除所有本地日程与配置数据吗？此操作无法撤销！');
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    ctx.events = [];
    if (settingsModal) settingsModal.style.display = 'none';
    onSkinOrDataChanged();
    alert('本地数据已物理粉碎擦除，应用已恢复初始状态。');
  });

  return {
    isSkinModalOpen: () => skinStoreModal?.style.display === 'flex',
    closeSkinModal: () => { if (skinStoreModal) skinStoreModal.style.display = 'none'; },
    isSettingsModalOpen: () => settingsModal?.style.display === 'flex',
    closeSettingsModal: () => { if (settingsModal) settingsModal.style.display = 'none'; }
  };
}
