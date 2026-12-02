export type SquashfsPageRead = (signal: AbortSignal) => Promise<SquashfsPage>;
export interface SquashfsPage {
  readonly entries: readonly {
    readonly name: string;
    readonly kind: 'directory' | 'file' | 'symlink' | 'special';
    readonly open?: SquashfsPageRead;
    readonly memberIndex?: number;
    readonly revision?: { readonly size: number; readonly modifiedAt: number };
  }[];
  readonly directoryIndex: number;
  readonly revision: { readonly size: number; readonly modifiedAt: number };
  readonly next?: SquashfsPageRead;
  readonly verify: (signal: AbortSignal) => Promise<void>;
}
