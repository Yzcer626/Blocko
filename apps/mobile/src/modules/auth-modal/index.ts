import { authState } from '../auth-state';
import { createAuthFlowModal } from './authFlows';
import { createDeregisterModal } from './deregister';
import { createUserMenu } from './userMenu';

export function initAuthUI(onAuthChanged?: () => void) {
  const container = document.getElementById('user-header-container');
  const modalBackdrop = document.getElementById('auth-modal');
  const deregisterBackdrop = document.getElementById('deregister-modal');
  if (!container || !modalBackdrop) return;

  const authFlow = createAuthFlowModal({ modalBackdrop, onAuthChanged });

  let userMenu: ReturnType<typeof createUserMenu> | null = null;

  const deregister = createDeregisterModal({
    deregisterBackdrop,
    onDeregisterSuccess: () => userMenu?.renderHeaderUser(),
    onAuthChanged
  });

  userMenu = createUserMenu({
    container,
    onOpenAuthModal: () => authFlow.openModal(),
    onOpenDeregisterModal: () => deregister.openDeregisterModal(),
    onAuthChanged
  });

  // Initial check auth from token
  authState.checkAuth().then(() => {
    userMenu?.renderHeaderUser();
  });

  return {
    openModal: authFlow.openModal,
    closeModal: authFlow.closeModal,
    isOpen: authFlow.isOpen,
    openDeregisterModal: deregister.openDeregisterModal,
    closeDeregisterModal: deregister.closeDeregisterModal,
    isDeregisterOpen: deregister.isDeregisterOpen
  };
}
