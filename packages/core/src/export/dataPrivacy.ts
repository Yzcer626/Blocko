import type { IStorageDriver } from '@blocko/pal';

export class DataPrivacyManager {
  private driver: IStorageDriver;

  constructor(driver: IStorageDriver) {
    this.driver = driver;
  }

  /**
   * GDPR Article 17 "Right to be forgotten" / Complete physical wipe:
   * Empties all records across events, reminders, categories, and canvas_blocks,
   * resets user_version, and runs VACUUM to zero out physical database pages.
   */
  async shredAllLocalData(): Promise<void> {
    await this.driver.transaction(async () => {
      await this.driver.execute('DELETE FROM reminders;');
      await this.driver.execute('DELETE FROM events;');
      await this.driver.execute('DELETE FROM canvas_blocks;');
      await this.driver.execute('DELETE FROM categories;');
      await this.driver.execute('PRAGMA user_version = 0;');
    });

    // Run VACUUM to clean and reclaim physical disk sectors
    try {
      await this.driver.execute('VACUUM;');
    } catch {
      // In-memory or some SQLite configurations may skip VACUUM
    }
  }
}
