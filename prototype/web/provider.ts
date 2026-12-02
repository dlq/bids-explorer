import { logicalFolder } from '../../src/core/logicalLayout.js';
import { participantDerivativeLayout } from '../../src/core/participantData.js';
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

  readonly #providers = new Map<string, DatasetProvider>();
  readonly #links: DirectoryEntry[];

  constructor(
    readonly provider: DatasetProvider,
    linked: readonly DatasetProvider[] = [],
  ) {
    this.browser = new DatasetBrowser(this);
    const register = (source: DatasetProvider) => {
      this.#providers.set(source.id, source);
      return this.browser.register({
        datasetUri: source.id,
        uri: source.id,
        relativePath: '',
        name: source.name,
        kind: 'directory',
      });
    };
    this.root = register(provider);
    this.#links = linked
      .filter((source) => source.id !== provider.id)
      .map(
        (source) =>
          this.browser.datasets().find((entry) => entry.datasetUri === source.id) ??
          register(source),
      );
    this.#links = [...new Set(this.#links)];
  }

  layout(participant: DirectoryEntry, signal: AbortSignal) {
    return participantDerivativeLayout(this, this.root, participant, signal, this.#links);
  }

  read(datasetUri: string, member: Member, limit: number, signal: AbortSignal) {
    const provider = this.#providers.get(datasetUri);
    if (!provider) throw new Error('Dataset is outside this session.');
    return readMember(provider, member, limit, signal);
  }

  async text(entry: DirectoryEntry, signal: AbortSignal) {
    const bytes = await this.read(entry.datasetUri, this.member(entry), 1024 * 1024, signal);
    return {
      sourceUri: entry.uri,
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      capturedAt: new Date().toISOString(),
      revision: { size: bytes.byteLength, modifiedAt: 0 },
    };
  }

  #entry(member: Member, datasetUri: string): DirectoryEntry {
    const entry: DirectoryEntry = {
      uri: JSON.stringify([member.id, member.revision]),
      datasetUri,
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
    const provider = this.#providers.get(directory.datasetUri)!;
    const { members, coverage } = await provider.list(directory.relativePath, signal);
    signal.throwIfAborted();
    const entries = members.map((member) => {
      const entry = this.#entry(member, directory.datasetUri);
      if (entry.kind !== 'directory' || directory.relativePath === 'derivatives') return entry;
      const subject = /^sub-([a-zA-Z0-9+]+)$/.exec(entry.name)?.[1];
      const session = /^ses-([a-zA-Z0-9+]+)$/.exec(entry.name)?.[1];
      const projected =
        subject && !directory.logical?.subject
          ? logicalFolder(directory, entry.name, 'subject', [entry], subject)
          : session && directory.logical?.subject
            ? logicalFolder(
                directory,
                entry.name,
                'session',
                [entry],
                directory.logical.subject,
                session,
              )
            : entry;
      this.#members.set(projected, member);
      return projected;
    });
    return { entries, coverage: coverage === 'complete' ? 'complete' : 'partial' };
  }

  async inspect(scan: Member, signal: AbortSignal, datasetUri = this.root.datasetUri) {
    const inventory = await collectMetadataInventory(
      {
        root: () =>
          Promise.resolve(this.browser.datasets().find((root) => root.datasetUri === datasetUri)!),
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
      this.#entry(scan, datasetUri),
      signal,
    );
    const originals = new Map<string, Member>();
    for (const level of inventory.levels)
      for (const entry of level.entries) originals.set(entry.uri, this.member(entry));

    const result = await resolveInheritance(
      inventory.target,
      inventory.levels,
      async (entry, readSignal) =>
        parseJsonMetadata(await this.text(entry, readSignal), readSignal),
      signal,
    );
    return { result, originals };
  }
}
