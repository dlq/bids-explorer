import './bids-explorer.js';
import type { DatasetProvider, Member } from './provider.js';

const explorer = document.querySelector('bids-explorer')!;
const { datasetId, datasetName, branchUrl, memberUrl } = explorer.dataset;

async function request(endpoint: string, parameters: Record<string, string>, signal: AbortSignal) {
  const url = new URL(endpoint, location.href);
  if (url.origin !== location.origin)
    throw new Error('The provider must use the BrainPortal origin.');
  url.search = new URLSearchParams(parameters).toString();
  const response = await fetch(url, {
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
  });
  if (response.ok) return response;
  if (response.type === 'opaqueredirect' || response.status === 401)
    throw new Error('Sign in to BrainPortal again to continue exploring.');
  const detail: unknown = await response.json().catch(() => undefined);
  if (detail && typeof detail === 'object' && 'error' in detail && typeof detail.error === 'string')
    throw new Error(detail.error);
  throw new Error('The dataset or member is unavailable to this BrainPortal session.');
}

const provider: DatasetProvider = {
  id: `cbrain:${datasetId}`,
  name: datasetName!,
  async list(path, signal) {
    const response = await request(branchUrl!, { path }, signal);
    const data = (await response.json()) as {
      members: Omit<Member, 'source'>[];
      coverage: 'complete' | 'incomplete';
    };
    return {
      coverage: data.coverage,
      members: data.members.map((member) => ({ ...member, source: datasetName! })),
    };
  },
  async read(member, maxBytes, signal) {
    const response = await request(
      memberUrl!,
      {
        member_id: member.id,
        revision: member.revision,
        limit: String(maxBytes),
      },
      signal,
    );
    const length = Number(response.headers.get('content-length') ?? 0);
    if (!Number.isSafeInteger(length) || length < 0 || length > maxBytes) {
      await response.body?.cancel();
      throw new Error('File exceeds the browser preview limit or has an invalid length.');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('The member response has no body.');
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) throw new Error('File exceeds the browser preview limit.');
        parts.push(value);
      }
      signal.throwIfAborted();
      return new Blob(parts).arrayBuffer();
    } finally {
      await reader.cancel();
    }
  },
};
explorer.provider = provider;
