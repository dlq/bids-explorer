import type { DirectoryEntry, DirectorySource, SourceRevision } from '../core/directory';

/** One revision per physical source for a bounded read operation, including archive aliases. */
export class SourceRevisions {
  private readonly snapshots = new Map<
    string,
    Promise<{ entry: DirectoryEntry; revision: SourceRevision }>
  >();
  constructor(
    private readonly source: Pick<DirectorySource, 'revision'>,
    private readonly signal: AbortSignal,
    private readonly changedMessage = 'Source changed during metadata inspection. Run Inspect again.',
  ) {}

  async track(entry: DirectoryEntry): Promise<void> {
    this.signal.throwIfAborted();
    const key = entry.archive?.sourceUri ?? entry.uri;
    let pending = this.snapshots.get(key);
    if (!pending) {
      pending = this.source.revision(entry).then((revision) => ({ entry, revision }));
      this.snapshots.set(key, pending);
    }
    try {
      await pending;
    } catch (error) {
      if (this.snapshots.get(key) === pending) this.snapshots.delete(key);
      throw error;
    }
    this.signal.throwIfAborted();
  }

  async verify(): Promise<void> {
    for (const pending of this.snapshots.values()) {
      this.signal.throwIfAborted();
      const { entry, revision } = await pending;
      const current = await this.source.revision(entry);
      if (current.size !== revision.size || current.modifiedAt !== revision.modifiedAt)
        throw new Error(this.changedMessage);
    }
    this.signal.throwIfAborted();
  }
}
