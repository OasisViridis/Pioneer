import { z } from 'zod';

/** Runtime representation of the zero-payload tuple required by every IPC handler. */
export const EmptyIpcRequestSchema = z.tuple([]);
