/** Cooks every sound away from the game, so that no frame is late, and hands them over one by one. */
import { menu } from './synth';

export interface Cooked {
  name: string;
  take: number;
  data: Float32Array<ArrayBuffer>;
}

const post = self as unknown as { postMessage(message: Cooked | 'done', transfer?: Transferable[]): void };
for (const { name, take, make } of menu()) {
  const data = make() as Float32Array<ArrayBuffer>;
  post.postMessage({ name, take, data }, [data.buffer]);
}
post.postMessage('done');
