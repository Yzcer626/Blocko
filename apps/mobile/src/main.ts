import { MobileSlidingWindowScheduler } from './adapters/mobile-sliding-scheduler';

export const mobileScheduler = new MobileSlidingWindowScheduler();

// Listen to native app state transition (sceneDidEnterBackground / appStateChange)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Re-balance queue when entering background
      mobileScheduler.rebalance();
    }
  });
}
