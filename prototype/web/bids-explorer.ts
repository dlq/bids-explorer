import { parseTable } from '../../src/core/tables.js';
import { describeEntry, type DirectoryEntry } from '../../src/core/directory.js';
import {
  acquisitionResourceLabel,
  acquisitionSummary,
  projectAcquisitionRows,
  type Acquisition,
} from '../../src/core/acquisitions.js';
import {
  directoryIcons,
  displayEntryLabel,
  displayFileDetails,
  displayFileType,
} from '../../src/core/treeDescriptions.js';
import { imageLimit, WebDataset, readMember } from './provider.js';
import type { DatasetProvider, Member } from './provider.js';

const template = document.createElement('template');
template.innerHTML = `
  <header><h2>BIDS Explorer</h2><span id="dataset"></span></header>
  <div class="layout">
    <nav aria-label="Dataset files">
      <div class="tree-heading"><h3>Dataset files</h3><button type="button" id="refresh" aria-label="Refresh dataset" title="Refresh dataset"><img alt="" /></button></div>
      <div id="tree"></div>
    </nav>
    <main>
      <div class="toolbar">
        <h3 id="scan">Select a scan</h3>
        <label>Viewer <select id="backend"><option>NiiVue</option><option>BrainBrowser</option></select></label>
      </div>
      <div id="viewer" aria-label="Scan preview"></div>
      <p id="image-status" role="status"></p>
      <section aria-labelledby="metadata-heading">
        <h3 id="metadata-heading">Inherited metadata</h3>
        <div id="metadata" aria-live="polite"></div>
      </section>
    </main>
  </div>`;

export class BidsExplorer extends HTMLElement {
  #provider?: DatasetProvider;
  #dataset?: WebDataset;
  #session?: AbortController;
  #metadataRequest?: AbortController;
  #imageRequest?: AbortController;
  #scan?: Member;
  #selected?: HTMLButtonElement;
  #shadow = this.attachShadow({ mode: 'open' });

  constructor() {
    super();
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./explorer.css', import.meta.url).href;
    this.#shadow.append(css, template.content.cloneNode(true));
    this.#get<HTMLImageElement>('#refresh img').src = new URL(
      './icons/refresh.svg',
      import.meta.url,
    ).href;
    this.#get('#refresh').addEventListener('click', () => this.refresh());
    this.#get('#backend').addEventListener('change', () => {
      if (this.#scan && /\.nii(?:\.gz)?$/i.test(this.#scan.path)) void this.#openScan();
    });
  }

  get provider() {
    return this.#provider;
  }

  set provider(provider: DatasetProvider | undefined) {
    this.#provider = provider;
    if (this.isConnected) this.#loadDataset();
  }

  connectedCallback() {
    // Honor properties assigned by a host before this custom element was registered.
    if (Object.hasOwn(this, 'provider')) {
      const provider = this.provider;
      delete (this as { provider?: DatasetProvider }).provider;
      this.#provider = provider;
    }
    this.#loadDataset();
  }

  refresh() {
    const dataset = this.#dataset;
    if (!dataset || !this.isConnected) return;
    dataset.browser.refresh(dataset.root);
    this.#loadDataset(dataset);
  }

  disconnectedCallback() {
    this.#cancel();
  }

  #get<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.#shadow.querySelector<T>(selector)!;
  }

  #cancel() {
    this.#session?.abort();
    this.#dataset?.browser.cancel();
    this.#metadataRequest?.abort();
    this.#imageRequest?.abort();
    this.#get('#viewer').replaceChildren();
  }

  #loadDataset(existing?: WebDataset) {
    this.#cancel();
    this.#dataset = undefined;
    this.#scan = undefined;
    this.#selected = undefined;
    this.#get('#scan').textContent = 'Select a scan';
    this.#get('#image-status').textContent = '';
    this.#get('#metadata').textContent = 'Select a scan to inspect its metadata.';
    this.#get('#dataset').textContent = this.#provider?.name ?? '';
    const tree = this.#get('#tree');
    this.#get<HTMLButtonElement>('#refresh').disabled = !this.#provider;
    if (!this.#provider) {
      tree.textContent = 'Connect a dataset provider.';
      return;
    }
    this.#session = new AbortController();
    const dataset = existing ?? new WebDataset(this.#provider);
    this.#dataset = dataset;
    void this.#list(dataset, dataset.root, tree, this.#session.signal);
  }

  async #list(
    dataset: WebDataset,
    directory: DirectoryEntry,
    container: HTMLElement,
    signal: AbortSignal,
  ) {
    container.textContent = 'Loading files…';
    try {
      const visible = await dataset.browser.children(directory);
      signal.throwIfAborted();
      const { coverage, error } = dataset.browser.snapshot(directory);
      if (error) throw new Error(error.message);
      const list = document.createElement('ul');
      const projected = await projectAcquisitionRows(visible, coverage === 'complete', signal);
      const labelKey = (entry: DirectoryEntry) =>
        JSON.stringify([
          displayEntryLabel(entry),
          displayFileDetails(entry),
          displayFileType(entry) ?? describeEntry(entry),
        ]);
      const counts = new Map<string, number>();
      const pathCounts = new Map<string, number>();
      for (const entry of visible) {
        const key = labelKey(entry);
        counts.set(key, (counts.get(key) ?? 0) + 1);
        pathCounts.set(entry.relativePath, (pathCounts.get(entry.relativePath) ?? 0) + 1);
      }
      for (const row of projected) {
        const entry = 'image' in row ? row.image : row;
        const member = dataset.member(entry);
        const display = displayEntryLabel(entry);
        const label = counts.get(labelKey(entry))! > 1 ? entry.name : display;
        const role = displayFileType(entry) ?? describeEntry(entry);
        const description = [
          displayFileDetails(entry),
          role === label || role === 'file' ? '' : role,
        ].filter(Boolean);
        if (pathCounts.get(entry.relativePath)! > 1) description.push(member.source, member.id);
        const item = document.createElement('li');
        list.append(item);
        if ('image' in row) {
          item.append(this.#acquisition(row, dataset, label, description, signal));
        } else if (member.kind === 'directory') {
          // Providers expose one merged logical directory for each path.
          const folder = document.createElement('details');
          const summary = document.createElement('summary');
          const contents = document.createElement('div');
          this.#labelRow(summary, label, description, entry);
          folder.append(summary, contents);
          item.append(folder);
          folder.addEventListener(
            'toggle',
            () => {
              if (folder.open && !contents.hasChildNodes())
                void this.#list(dataset, entry, contents, signal);
            },
            { signal },
          );
        } else {
          item.append(this.#fileRow(entry, member, label, description, signal));
        }
      }
      container.replaceChildren(list);
      if (!list.childElementCount || coverage === 'partial') {
        const note = document.createElement('p');
        note.textContent =
          coverage === 'partial' ? 'Directory listing is incomplete.' : 'No BIDS entries to show.';
        container.append(note);
      }
    } catch (error) {
      if (!signal.aborted) container.textContent = `Could not list files. ${String(error)}`;
    }
  }

  #fileRow(
    entry: DirectoryEntry,
    member: Member,
    label: string,
    description: string[],
    signal: AbortSignal,
    metadataOnly = false,
  ) {
    const button = document.createElement('button');
    button.type = 'button';
    this.#labelRow(button, label, description, entry, metadataOnly);
    if (metadataOnly) {
      button.dataset.metadataFor = entry.relativePath;
      delete button.dataset.path;
    }
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => this.#select(member, button, metadataOnly), { signal });
    return button;
  }

  #acquisition(
    acquisition: Acquisition,
    dataset: WebDataset,
    label: string,
    description: string[],
    signal: AbortSignal,
  ): HTMLDetailsElement {
    const group = document.createElement('details');
    const summary = document.createElement('summary');
    const image = acquisition.image;
    this.#labelRow(summary, label, description, image);
    summary.dataset.acquisition = image.relativePath;
    delete summary.dataset.path;
    group.append(summary);
    const children = document.createElement('ul');
    group.append(children);
    const append = (node: HTMLElement) => {
      const child = document.createElement('li');
      child.append(node);
      children.append(child);
    };
    group.addEventListener(
      'toggle',
      () => {
        if (!group.open || children.hasChildNodes()) return;
        if (acquisition.echoes) {
          for (const member of acquisition.members)
            append(
              this.#fileRow(member, dataset.member(member), displayEntryLabel(member), [], signal),
            );
          for (const echo of acquisition.echoes) {
            const detail = displayFileDetails(echo.image)
              .split(' · ')
              .find((value) => value.startsWith('Echo '));
            append(
              this.#acquisition(echo, dataset, detail ?? displayEntryLabel(echo.image), [], signal),
            );
          }
        } else {
          const original = dataset.member(image);
          append(this.#fileRow(image, original, 'Image', ['NIfTI image'], signal));
          append(
            this.#fileRow(
              image,
              original,
              'Acquisition metadata',
              ['Including inherited values'],
              signal,
              true,
            ),
          );
          for (const member of acquisition.members)
            append(
              this.#fileRow(
                member,
                dataset.member(member),
                acquisitionResourceLabel(member),
                [],
                signal,
              ),
            );
        }
      },
      { signal },
    );
    return group;
  }

  #labelRow(
    row: HTMLElement,
    label: string,
    description: string[],
    entry: DirectoryEntry,
    metadataOnly = false,
  ) {
    row.classList.add('tree-row');
    row.dataset.path = entry.relativePath;
    row.title = entry.relativePath;
    const role = describeEntry(entry);
    const iconName = metadataOnly
      ? 'info'
      : entry.kind === 'directory'
        ? (directoryIcons[role] ?? 'folder')
        : /\.nii(?:\.gz)?$/i.test(entry.name)
          ? 'imaging'
          : entry.name.endsWith('.json')
            ? 'json'
            : entry.name.endsWith('.tsv')
              ? 'list-flat'
              : entry.name.endsWith('.edf')
                ? 'pulse'
                : 'file';
    const icon = document.createElement('img');
    icon.className = 'tree-icon';
    icon.src = new URL(`./icons/${iconName}.svg`, import.meta.url).href;
    icon.alt = '';
    const text = document.createElement('span');
    text.textContent = label;
    if (description.length) {
      const secondary = document.createElement('small');
      secondary.textContent = description.join(' · ');
      text.append(secondary);
    }
    row.append(icon, text);
  }

  #select(scan: Member, button: HTMLButtonElement, metadataOnly: boolean) {
    this.#scan = scan;
    this.#selected?.setAttribute('aria-pressed', 'false');
    this.#selected = button;
    button.setAttribute('aria-pressed', 'true');
    this.#get('#scan').textContent = scan.path.split('/').at(-1)!;
    this.dispatchEvent(
      new CustomEvent('bids-selection-change', {
        detail: { ...scan },
        bubbles: true,
        composed: true,
      }),
    );
    if (this.#scan !== scan || !this.isConnected) return;
    if (/\.nii(?:\.gz)?$/i.test(scan.path)) {
      void this.#showMetadata(this.#dataset!, scan);
      if (metadataOnly) {
        this.#imageRequest?.abort();
        this.#get('#viewer').replaceChildren();
        this.#get('#image-status').textContent = '';
      } else void this.#openScan();
    } else {
      this.#metadataRequest?.abort();
      this.#get('#metadata').textContent = 'Select a scan to inspect its inherited metadata.';
      void this.#openFile(scan);
    }
  }

  async #showMetadata(dataset: WebDataset, scan: Member) {
    this.#metadataRequest?.abort();
    this.#metadataRequest = new AbortController();
    const { signal } = this.#metadataRequest;
    const panel = this.#get('#metadata');
    panel.textContent = 'Resolving metadata…';
    try {
      const { result, originals } = await dataset.inspect(scan, signal);
      signal.throwIfAborted();
      panel.replaceChildren();
      const note = document.createElement('p');
      note.textContent = `Scan source: ${scan.source} (revision ${scan.revision})`;
      panel.append(note);
      const overview = acquisitionSummary(result);
      if (overview) {
        const description = document.createElement('p');
        description.textContent = overview.text;
        panel.append(description);
      }
      if (result.issues.length || !result.fields.length) {
        const status = document.createElement('p');
        status.textContent = result.issues.join(' · ') || 'No applicable metadata fields.';
        panel.append(status);
        return;
      }
      const table = document.createElement('table');
      const headers = table.createTHead().insertRow();
      for (const label of ['Field', 'Value', 'Source and overrides']) {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = label;
        headers.append(cell);
      }
      const body = table.createTBody();
      for (const field of result.fields) {
        const row = body.insertRow();
        row.insertCell().textContent = field.key;
        const value = row.insertCell();
        if (field.value.valueText.length > 120) {
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = 'Show recorded value';
          const full = document.createElement('pre');
          full.textContent = field.value.valueText;
          details.append(summary, full);
          value.append(details);
        } else {
          value.textContent = field.value.valueText;
        }
        const provenance = row.insertCell();
        for (const value of [...field.history].reverse()) {
          const member = originals.get(value.sourceUri)!;
          const line = document.createElement('div');
          line.textContent = `${member.path} · ${member.source} (rev ${member.revision})${value === field.value ? '' : ` · overridden: ${value.valueText}`}`;
          provenance.append(line);
        }
      }
      panel.append(table);
    } catch (error) {
      if (!signal.aborted) panel.textContent = `Could not resolve metadata. ${String(error)}`;
    }
  }

  async #openFile(member: Member) {
    this.#imageRequest?.abort();
    this.#imageRequest = new AbortController();
    const { signal } = this.#imageRequest;
    this.#get('#viewer').replaceChildren();
    const status = this.#get('#image-status');
    status.textContent = 'Opening file…';
    try {
      if (
        !/\.(?:json|tsv|md|txt|bval|bvec)$|(?:^|\/)(?:README|CHANGES|LICENSE)$/i.test(member.path)
      ) {
        status.textContent = 'A browser preview is unavailable for this file type.';
        return;
      }
      const bytes = await readMember(this.#provider!, member, 1024 * 1024, signal);
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const viewer = this.#get('#viewer');
      if (member.path.endsWith('.tsv')) {
        const parsed = await parseTable(
          {
            text,
            sourceUri: member.id,
            revision: { size: bytes.byteLength, modifiedAt: 0 },
            capturedAt: new Date().toISOString(),
          },
          signal,
        );
        signal.throwIfAborted();
        const table = document.createElement('table');
        const headers = table.createTHead().insertRow();
        for (const label of parsed.columns) {
          const cell = document.createElement('th');
          cell.scope = 'col';
          cell.textContent = label;
          headers.append(cell);
        }
        const body = table.createTBody();
        for (const row of parsed.rows.slice(0, 100)) {
          const rendered = body.insertRow();
          for (const cell of row.cells) rendered.insertCell().textContent = cell;
        }
        const scroll = document.createElement('div');
        scroll.className = 'table-preview';
        scroll.tabIndex = 0;
        scroll.setAttribute('aria-label', 'Table preview');
        scroll.append(table);
        viewer.append(scroll);
        if (parsed.rows.length > 100) {
          const limit = document.createElement('p');
          limit.textContent = `Showing 100 of ${parsed.rows.length} rows.`;
          viewer.append(limit);
        }
      } else {
        const preview = document.createElement('pre');
        preview.textContent = text;
        viewer.append(preview);
      }
      status.textContent = `Source: ${member.source}`;
    } catch (error) {
      if (!signal.aborted) status.textContent = `Could not preview file. ${String(error)}`;
    }
  }

  async #openScan() {
    this.#imageRequest?.abort();
    this.#imageRequest = new AbortController();
    const { signal } = this.#imageRequest;
    const viewer = this.#get('#viewer');
    const status = this.#get('#image-status');
    viewer.replaceChildren();
    if (!this.#scan || !this.#provider || !/\.nii(?:\.gz)?$/i.test(this.#scan.path)) return;
    const scan = this.#scan;
    const backend = this.#get<HTMLSelectElement>('#backend').value;
    status.textContent = `Opening scan in ${backend}…`;
    try {
      const bytes = await readMember(this.#provider, scan, imageLimit, signal);
      const frame = document.createElement('iframe');
      const url = new URL('./viewer.html', import.meta.url);
      frame.title = `${backend} scan viewer`;
      frame.src = url.href;
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => {
        status.textContent = `${backend} did not finish loading.`;
        channel.port1.close();
        channel.port2.close();
        frame.remove();
      }, 30_000);
      signal.addEventListener(
        'abort',
        () => {
          window.clearTimeout(timer);
          channel.port1.close();
          channel.port2.close();
          frame.remove();
        },
        { once: true },
      );
      channel.port1.onmessage = ({ data }: MessageEvent<{ error?: string }>) => {
        window.clearTimeout(timer);
        if (!signal.aborted) {
          status.textContent = data.error
            ? `Could not open scan. ${data.error}`
            : `${backend} ready.`;
          if (data.error) frame.remove();
        }
        channel.port1.close();
      };
      frame.addEventListener(
        'load',
        () => {
          frame.contentWindow?.postMessage(
            { backend, bytes, name: scan.path.split('/').at(-1) },
            url.origin,
            [channel.port2, bytes],
          );
        },
        { once: true, signal },
      );
      viewer.append(frame);
    } catch (error) {
      if (!signal.aborted) status.textContent = `Could not open scan. ${String(error)}`;
    }
  }
}

if (!customElements.get('bids-explorer')) customElements.define('bids-explorer', BidsExplorer);

declare global {
  interface HTMLElementTagNameMap {
    'bids-explorer': BidsExplorer;
  }
}
