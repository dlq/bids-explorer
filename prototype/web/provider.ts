import type { DirectoryEntry } from '../../src/core/directory.js';
import { inheritanceBoundary, resolveInheritance } from '../../src/core/inheritance.js';
import { parseJsonMetadata } from '../../src/core/metadata.js';

export interface Member {
  readonly id: string;
  readonly path: string;
  readonly kind: 'directory' | 'file';
  readonly source: string;
  readonly revision: string;
}

export interface DatasetProvider {
  readonly id: string;
  readonly name: string;
  list(
    path: string,
    signal: AbortSignal,
  ): Promise<{
    members: readonly Member[];
    coverage: 'complete' | 'incomplete';
  }>;
  /** Return the exact listed revision, or reject. Enforce maxBytes before buffering. */
  read(member: Member, maxBytes: number, signal: AbortSignal): Promise<ArrayBuffer>;
}

export const imageLimit = 32 * 1024 * 1024;

export async function readMember(
  provider: DatasetProvider,
  member: Member,
  maxBytes: number,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  signal.throwIfAborted();
  const bytes = await provider.read(member, maxBytes, signal);
  signal.throwIfAborted();
  if (bytes.byteLength > maxBytes) throw new Error('File exceeds the preview size limit.');
  return bytes;
}

export async function inspectMetadata(
  provider: DatasetProvider,
  scan: Member,
  signal: AbortSignal,
) {
  const originals = new Map<string, Member>();
  const toEntry = (member: Member): DirectoryEntry => {
    const uri = JSON.stringify([member.id, member.revision]);
    originals.set(uri, member);
    return {
      uri,
      datasetUri: provider.id,
      name: member.path.split('/').at(-1)!,
      kind: member.kind,
      relativePath: member.path,
    };
  };
  const target = toEntry(scan);
  const boundary = inheritanceBoundary(target);
  const parts = scan.path.split('/').slice(0, -1);
  const start = boundary ? boundary.split('/').length : 0;
  const levels = [];
  for (let i = start; i <= parts.length; i++) {
    signal.throwIfAborted();
    const relativePath = parts.slice(0, i).join('/');
    const branch = await provider.list(relativePath, signal);
    levels.push({ relativePath, coverage: branch.coverage, entries: branch.members.map(toEntry) });
  }

  const result = await resolveInheritance(
    target,
    levels,
    async (entry, readSignal) => {
      const bytes = await readMember(provider, originals.get(entry.uri)!, 1024 * 1024, readSignal);
      return parseJsonMetadata(
        {
          sourceUri: entry.uri,
          text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
          capturedAt: new Date().toISOString(),
          revision: { size: bytes.byteLength, modifiedAt: 0 },
        },
        readSignal,
      );
    },
    signal,
  );
  return { result, originals };
}
