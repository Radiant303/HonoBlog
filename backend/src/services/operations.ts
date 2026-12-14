import type { AppDatabase } from "../database/connection";
import { CommentService } from "./comments";
import { ManagementService } from './management';

import { OverviewService } from './overview';

export function createOperations(database: AppDatabase) {
  return { comments: new CommentService(database), management: new ManagementService(database), overview: new OverviewService(database) };
}
export type Operations = ReturnType<typeof createOperations>;
