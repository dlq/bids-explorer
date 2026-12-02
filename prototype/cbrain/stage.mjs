import { cp, mkdir, rm } from 'node:fs/promises';

const staged = new URL('../../dist/cbrain-bids-explore/', import.meta.url);
await rm(staged, { recursive: true, force: true });
await cp(new URL('./overlay/', import.meta.url), staged, { recursive: true });
await mkdir(new URL('public/', staged), { recursive: true });
await cp(
  new URL('../../dist/bids-explorer-web/', import.meta.url),
  new URL('public/bids-explorer/', staged),
  {
    recursive: true,
  },
);
await cp(
  new URL('./explore-partial.html.erb', import.meta.url),
  new URL('explore-partial.html.erb', staged),
);
await cp(new URL('./install.sh', import.meta.url), new URL('install.sh', staged));
