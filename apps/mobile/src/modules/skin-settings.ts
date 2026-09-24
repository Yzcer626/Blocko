import { DlcStoreManager, DesignTokensInjector } from '@blocko/ui';
import { BUILTIN_SKINS } from '@blocko/skins';

export function applyMobileSkinCssOverride(cssOverride?: string) {
  let styleEl = document.getElementById('blocko-skin-css') as HTMLStyleElement;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'blocko-skin-css';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssOverride || '';
}

export function initMobileSkinStore(onSkinChanged?: () => void) {
  const dlcManager = new DlcStoreManager(BUILTIN_SKINS, navigator.onLine);
  const tokensInjector = new DesignTokensInjector();

  const SKIN_STORAGE_KEY = 'blocko_mobile_active_skin_id';
  const savedSkinId = localStorage.getItem(SKIN_STORAGE_KEY) || 'default-light';
  const initialSkin = BUILTIN_SKINS.find((s) => s.id === savedSkinId) || BUILTIN_SKINS[0]!;

  dlcManager.setActiveSkin(initialSkin.id);
  tokensInjector.applyTokens(initialSkin.tokens);
  applyMobileSkinCssOverride(initialSkin.manifest?.css_override);
  document.documentElement.setAttribute('data-skin', initialSkin.id);
  document.documentElement.setAttribute('data-theme', initialSkin.id === 'cyber-dark' ? 'dark' : 'light');

  const skinModal = document.getElementById('m-skin-modal') as HTMLElement;
  const skinList = document.getElementById('m-skin-list') as HTMLElement;

  function renderMobileSkinList() {
    if (!skinList) return;
    skinList.innerHTML = '';
    const { available } = dlcManager.getDisplaySkins();
    const currentState = dlcManager.getState();

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const card = document.createElement('div');
      card.className = `m-skin-item ${isApplied ? 'active-skin' : ''}`;

      card.innerHTML = `
        <div class="m-skin-thumb-wrap">
          <img class="m-skin-thumb" alt="${skin.name}" />
        </div>
        <div class="m-skin-meta">
          <div class="m-skin-name">
            <span>${skin.name}</span>
            ${isApplied ? '<span class="m-skin-tag">已装配</span>' : ''}
          </div>
          <div class="m-skin-desc">${skin.description}</div>
        </div>
        <button class="m-btn ${isApplied ? 'm-btn-ghost' : 'm-btn-primary'} m-btn-apply" ${isApplied ? 'disabled' : ''}>
          ${isApplied ? '已生效' : '使用'}
        </button>
      `;

      const thumbImg = card.querySelector('.m-skin-thumb') as HTMLImageElement;
      if (thumbImg) {
        thumbImg.src = skin.thumbnail;
      }

      const applyBtn = card.querySelector('.m-btn-apply') as HTMLButtonElement;
      applyBtn?.addEventListener('click', () => {
        tokensInjector.clearTokens();
        tokensInjector.applyTokens(skin.tokens);
        applyMobileSkinCssOverride(skin.manifest?.css_override);
        dlcManager.setActiveSkin(skin.id);
        localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
        document.documentElement.setAttribute('data-skin', skin.id);
        document.documentElement.setAttribute('data-theme', skin.id === 'cyber-dark' ? 'dark' : 'light');
        renderMobileSkinList();
        onSkinChanged?.();
      });

      skinList.appendChild(card);
    });
  }

  document.getElementById('m-btn-skin')?.addEventListener('click', () => {
    dlcManager.setOnline(navigator.onLine);
    renderMobileSkinList();
    if (skinModal) skinModal.style.display = 'flex';
  });

  document.getElementById('m-btn-skin-close')?.addEventListener('click', () => {
    if (skinModal) skinModal.style.display = 'none';
  });

  skinModal?.addEventListener('click', (e) => {
    if (e.target === skinModal) {
      skinModal.style.display = 'none';
    }
  });

  return { dlcManager, tokensInjector };
}
