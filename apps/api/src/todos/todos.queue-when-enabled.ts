import { ConditionalModule } from '@nestjs/config';
import { TodosQueueModule } from './todos.queue.js';

/**
 * Registers TodosQueueModule unless QUEUE_ENABLED is "false". Keep it one const: every
 * importer gets the same Promise, so Nest registers one module and one Queue. It is in its
 * own file, because registerWhen starts a 5 s timer when it runs.
 */
export const TodosQueueWhenEnabled = ConditionalModule.registerWhen(
  TodosQueueModule,
  'QUEUE_ENABLED',
);
