import { DatasetBrowser, type DirectoryListing } from '../../src/core/browser.js';
import { collectMetadataInventory } from '../../src/core/metadataInventory.js';
import type { DirectoryEntry } from '../../src/core/directory.js';
import { resolveInheritance } from '../../src/core/inheritance.js';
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

export const imageLimit = 64 * 1024 * 1024;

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

/** Adapt provider members once at the boundary, retaining opaque ID plus revision. */
export class WebDataset {
  readonly browser: DatasetBrowser<WebDataset>;
  readonly root: DirectoryEntry;
  readonly #members = new WeakMap<DirectoryEntry, Member>();

  constructor(readonly provider: DatasetProvider) {
    this.browser = new DatasetBrowser(this);
    this.root = this.browser.register({
      datasetUri: provider.id,
      uri: provider.id,
      relativePath: '',
      name: provider.name,
      kind: 'directory',
    });
  }

  #entry(member: Member): DirectoryEntry {
    const entry: DirectoryEntry = {
      uri: JSON.stringify([member.id, member.revision]),
      datasetUri: this.provider.id,
      name: member.path.split('/').at(-1)!,
      kind: member.kind,
      relativePath: member.path,
      // The logical path alone does not identify a physical file choice.
      logical: member.kind === 'file' ? { kind: 'resource', sources: [] } : undefined,
    };
    this.#members.set(entry, member);
    return entry;
  }

  member(entry: DirectoryEntry): Member {
    const member = this.#members.get(entry);
    if (!member) throw new Error('Directory entry is outside this dataset session.');
    return member;
  }

  async listBranch(directory: DirectoryEntry, signal: AbortSignal): Promise<DirectoryListing> {
    const { members, coverage } = await this.provider.list(directory.relativePath, signal);
    signal.throwIfAborted();
    const entries = members.map((member) => this.#entry(member));
    return { entries, coverage: coverage === 'complete' ? 'complete' : 'partial' };
  }

  async inspect(scan: Member, signal: AbortSignal) {
    const inventory = await collectMetadataInventory(
      {
        root: () => Promise.resolve(this.root),
        list: async (directory, abort) => {
          // Read again to confirm the selected physical revision and include all candidates.
          const { entries, coverage } = await this.listBranch(directory, abort);
          return {
            entries,
            error: coverage === 'partial' ? 'Directory listing is incomplete.' : undefined,
          };
        },
        resource: (entry) => entry,
        track: () => Promise.resolve(), // The provider checks the exact listed revision on read.
      },
      this.#entry(scan),
      signal,
    );
    const originals = new Map<string, Member>();
    for (const level of inventory.levels)
      for (const entry of level.entries) originals.set(entry.uri, this.member(entry));

    const result = await resolveInheritance(
      inventory.target,
      inventory.levels,
      async (entry, readSignal) => {
        const bytes = await readMember(this.provider, this.member(entry), 1024 * 1024, readSignal);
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
}
