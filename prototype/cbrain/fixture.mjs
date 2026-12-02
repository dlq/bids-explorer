import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { syntheticProvider } from '../../dist/bids-explorer-web/prototype/web/synthetic.js';

const destination = process.argv[2];
if (!destination) throw new Error('Pass an empty destination for the synthetic BIDS collection.');
const provider = syntheticProvider();
const signal = new AbortController().signal;

async function writeBranch(path) {
  await mkdir(join(destination, path), { recursive: true });
  for (const member of (await provider.list(path, signal)).members) {
    if (member.kind === 'directory') {
      await writeBranch(member.path);
    } else {
      const bytes = await provider.read(member, 64 * 1024 * 1024, signal);
      await writeFile(join(destination, member.path), new Uint8Array(bytes), { flag: 'wx' });
    }
  }
}

await writeBranch('');
