import { DlcStoreManager, DesignTokensInjector } from '@blocko/ui';
import { CalendarExporter } from '@blocko/core';
import { BUILTIN_SKINS } from '../adapters/builtin-skins';
import { CalendarAppContext } from './calendar-state';
import { STORAGE_KEY } from './event-store';

export function initSkinStoreAndSettings(
  ctx: CalendarAppContext,
  onSkinOrDataChanged: () => void
) {
  const dlcManager = new DlcStoreManager(BUILTIN_SKINS, navigator.onLine);
  const tokensInjector = new DesignTokensInjector();

  const initialSkin = BUILTIN_SKINS.find((s) => s.id === 'default-light') || BUILTIN_SKINS[0]!;
  tokensInjector.applyTokens(initialSkin.tokens);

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

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const card = document.createElement('div');
      card.className = `skin-card ${isApplied ? 'active-skin' : ''}`;

      card.innerHTML = `
        <div class="skin-preview-wrap">
          <img class="skin-preview-img" src="${skin.thumbnail}" alt="${skin.name}" />
        </div>
        <div class="skin-card-info">
          <div class="skin-card-title">
            <span>${skin.name}</span>
            ${isApplied ? '<span class="skin-badge-applied">当前装配</span>' : ''}
          </div>
          <div class="skin-card-desc">${skin.description}</div>
          <div class="skin-card-author">作者: ${skin.author} · v${skin.version}</div>
        </div>
        <div class="skin-card-actions">
          <button class="btn btn-primary btn-apply-skin" style="flex: 1;" ${isApplied ? 'disabled' : ''}>
            ${isApplied ? '已生效' : '装配皮肤'}
          </button>
        </div>
      `;

      const applyBtn = card.querySelector('.btn-apply-skin') as HTMLButtonElement;
      applyBtn?.addEventListener('click', () => {
        tokensInjector.clearTokens();
        tokensInjector.applyTokens(skin.tokens);
        dlcManager.setActiveSkin(skin.id);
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
