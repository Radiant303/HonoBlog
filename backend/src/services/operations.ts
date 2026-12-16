import type { AppDatabase } from "../database/connection";
import { CommentService } from "./comments";
import { ManagementService } from './management';

import { OverviewService } from './overview';
import { LogService } from './logs';

export function createOperations(database: AppDatabase, options: { loginAvailable?: () => boolean } = {}) {
  return { comments: new CommentService(database, options.loginAvailable), management: new ManagementService(database),
    overview: new OverviewService(database), logs: new LogService(database) };
}
export type Operations = ReturnType<typeof createOperations>;
