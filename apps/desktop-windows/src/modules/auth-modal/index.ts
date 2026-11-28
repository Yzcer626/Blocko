import { authState } from '../auth-state';
import { createAuthFlowsModal } from './authFlows';
import { createDeregisterModal } from './deregister';
import { createUserMenu } from './userMenu';

export function initAuthUI(onAuthChanged?: () => void) {
  const container = document.getElementById('user-header-container');
  const modalBackdrop = document.getElementById('auth-modal');
  const deregisterBackdrop = document.getElementById('deregister-modal');
  if (!container || !modalBackdrop) return;

  let renderUser = () => {};

  const authFlows = createAuthFlowsModal({
    modalBackdrop,
    onAuthChanged
  });

  const deregister = createDeregisterModal({
    deregisterBackdrop,
    onDeregistered: () => renderUser(),
    onAuthChanged
  });

  const userMenu = createUserMenu({
    container,
    onOpenAuthModal: () => authFlows.openModal(),
    onOpenDeregisterModal: () => deregister.openDeregisterModal(),
    onAuthChanged
  });

  renderUser = userMenu.renderHeaderUser;

  authState.subscribe(() => {
    userMenu.renderHeaderUser();
  });

  authState.checkAuth().then(() => {
    userMenu.renderHeaderUser();
  });

  return {
    openModal: authFlows.openModal,
    closeModal: authFlows.closeModal,
    isOpen: authFlows.isOpen,
    openDeregisterModal: deregister.openDeregisterModal,
    closeDeregisterModal: deregister.closeDeregisterModal,
    isDeregisterOpen: deregister.isDeregisterOpen
  };
}
