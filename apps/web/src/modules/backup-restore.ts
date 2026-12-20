import { bindCalendarBackupRestore } from '@blocko/ui';
import type { CalendarAppContext } from './calendar-state';
import { commitEventChanges } from './event-store';

export { readBackup } from '@blocko/ui';

export function bindBackupRestore(ctx: CalendarAppContext, refresh: () => void) {
  return bindCalendarBackupRestore(ctx, commitEventChanges, refresh);
}
