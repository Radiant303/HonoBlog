import type { AppDatabase } from "../database/connection";
import { CommentService } from "./comments";
import { ManagementService } from './management';

import { OverviewService } from './overview';
import { LogService } from './logs';
import { TransferService } from './transfer';

export function createOperations(database: AppDatabase, options: { loginAvailable?: () => boolean } = {}) {
  return { comments: new CommentService(database, options.loginAvailable), management: new ManagementService(database),
    overview: new OverviewService(database), logs: new LogService(database), transfer: new TransferService(database) };
}
export type Operations = ReturnType<typeof createOperations>;
