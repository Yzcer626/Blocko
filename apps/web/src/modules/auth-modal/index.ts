import { authState } from '../auth-state';
import { createAuthModalController } from './authFlows';
import { createDeregisterModalController } from './deregister';
import { createUserMenuController } from './userMenu';

export function initAuthUI(onAuthChanged?: () => void, openSettings?: () => void) {
  const container = document.getElementById('user-header-container');
  const modalBackdrop = document.getElementById('auth-modal');
  const deregisterBackdrop = document.getElementById('deregister-modal');
  if (!container || !modalBackdrop) return;

  const authModal = createAuthModalController(modalBackdrop, onAuthChanged);

  let renderHeaderUserRef: () => void = () => {};
  const deregisterModal = createDeregisterModalController(deregisterBackdrop, {
    onDeregistered: () => renderHeaderUserRef(),
    onAuthChanged
  });

  const userMenu = createUserMenuController(container, {
    onOpenSettings: openSettings ?? (() => {
      const settings = document.getElementById('settings-modal');
      if (settings) settings.style.display = 'flex';
    }),
    onOpenAuthModal: () => authModal.openModal(),
    onOpenDeregisterModal: () => deregisterModal.openDeregisterModal(),
    onAuthChanged
  });
  renderHeaderUserRef = userMenu.renderHeaderUser;

  // Subscribe to auth state changes
  authState.subscribe(() => {
    userMenu.renderHeaderUser();
  });

  // Initial check auth from token
  authState.checkAuth().then(() => {
    userMenu.renderHeaderUser();
  });

  return {
    openModal: authModal.openModal,
    closeModal: authModal.closeModal,
    isOpen: () => modalBackdrop.style.display !== 'none',
    openDeregisterModal: deregisterModal.openDeregisterModal,
    closeDeregisterModal: deregisterModal.closeDeregisterModal,
    isDeregisterOpen: () => Boolean(deregisterBackdrop && deregisterBackdrop.style.display !== 'none')
  };
}
