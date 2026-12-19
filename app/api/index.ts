import type { IncomingMessage, ServerResponse } from 'node:http';
import { createMeter8004Handler } from '../src/server.js';

const app = createMeter8004Handler();

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return app.handler(req, res);
}
