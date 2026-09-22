import type { IStorageDriver } from '@blocko/pal';
import type { Migration } from './schema';
import { ALL_MIGRATIONS } from './schema';

export class MigrationRunner {
  private driver: IStorageDriver;

  constructor(driver: IStorageDriver) {
    this.driver = driver;
  }

  /**
   * Get current PRAGMA user_version
   */
  async getCurrentVersion(): Promise<number> {
    const result = await this.driver.query<{ user_version: number }>('PRAGMA user_version;');
    if (result.length > 0 && result[0] && typeof result[0].user_version === 'number') {
      return result[0].user_version;
    }
    return 0;
  }

  /**
   * Run pending migrations sequentially in a transaction.
   * If any step fails, transaction rolls back and user_version remains intact.
   */
  async runMigrations(migrations: Migration[] = ALL_MIGRATIONS): Promise<number> {
    // Enable foreign keys
    await this.driver.execute('PRAGMA foreign_keys = ON;');

    const currentVersion = await this.getCurrentVersion();
    const pending = migrations
      .filter(m => m.version > currentVersion)
      .sort((a, b) => a.version - b.version);

    if (pending.length === 0) {
      return currentVersion;
    }

    let latestVersion = currentVersion;

    for (const migration of pending) {
      await this.driver.transaction(async () => {
        for (const sql of migration.up) {
          await this.driver.execute(sql);
        }
        // Update PRAGMA user_version
        await this.driver.execute(`PRAGMA user_version = ${migration.version};`);
        latestVersion = migration.version;
      });
    }

    return latestVersion;
  }
}
