import { DescriptionQueue } from '../../src/core/descriptionQueue.js';
import {
  isRootParticipant,
  type ParticipantDerivativeLayout,
} from '../../src/core/participantData.js';
import { describeWebEntry } from './descriptions.js';
import { parseTable } from '../../src/core/tables.js';
import { describeEntry, entryKey, type DirectoryEntry } from '../../src/core/directory.js';
import {
  acquisitionCollection,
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
  descriptionPlan,
  type DescriptionOptions,
} from '../../src/core/treeDescriptions.js';
import { imageLimit, WebDataset } from './provider.js';
import type { DatasetProvider, Member } from './provider.js';

const template = document.createElement('template');
template.innerHTML = `
  <header><h2>BIDS Explorer</h2><span id="dataset"></span><span id="dataset-description"></span></header>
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
  #linked: readonly DatasetProvider[] = [];
  #options: DescriptionOptions = { participantColumn: '', sessionColumn: '' };
  #descriptions?: DescriptionQueue;
  #descriptionRows = new Map<
    string,
    { entry: DirectoryEntry; render: ((text: string, title: string) => void)[] }
  >();
  #scanDataset = '';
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
    if (this.#provider && this.#provider.id !== provider?.id) this.#linked = [];
    this.#provider = provider;
    if (this.isConnected) this.#loadDataset();
  }

  set derivativeProviders(providers: readonly DatasetProvider[]) {
    this.#linked = [...providers];
    if (this.isConnected) this.#loadDataset();
  }

  set descriptionOptions(options: DescriptionOptions) {
    this.#options = { ...options };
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
    this.#descriptions?.clear();
    this.#descriptionRows.clear();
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
    this.#get('#dataset-description').textContent = '';
    this.#get('#dataset-description').title = '';
    const tree = this.#get('#tree');
    this.#get<HTMLButtonElement>('#refresh').disabled = !this.#provider;
    if (!this.#provider) {
      tree.textContent = 'Connect a dataset provider.';
      return;
    }
    this.#session = new AbortController();
    const dataset = existing ?? new WebDataset(this.#provider, this.#linked);
    this.#dataset = dataset;
    this.#descriptions = new DescriptionQueue(
      (entry, signal) =>
        describeWebEntry(
          dataset,
          this.#descriptionRows.get(entryKey(entry))!.entry,
          this.#options,
          signal,
        ),
      (entry) => {
        const description = this.#descriptions?.snapshot(entry).description;
        if (!description) return;
        const title = description.evidence
          .map(
            (value) =>
              `${value.sourceUri}${value.line ? ', line ' + value.line : ''}: ${value.value}`,
          )
          .join('\n');
        for (const render of this.#descriptionRows.get(entryKey(entry))?.render ?? [])
          render(description.text, title);
      },
    );
    this.#enrich(dataset.root, (text, title) => {
      this.#get('#dataset-description').textContent = text === dataset.root.name ? '' : text;
      this.#get('#dataset-description').title = title;
    });
    void this.#list(dataset, dataset.root, tree, this.#session.signal);
  }

  async #list(
    dataset: WebDataset,
    directory: DirectoryEntry,
    container: HTMLElement,
    signal: AbortSignal,
    view?: { layout?: ParticipantDerivativeLayout; sessionless?: boolean },
  ) {
    container.textContent = 'Loading files…';
    try {
      const listed = await dataset.browser.children(directory);
      const visible = view?.sessionless
        ? listed.filter((entry) => entry.logical?.kind !== 'session')
        : listed;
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
      const participant =
        directory.datasetUri === dataset.root.datasetUri && isRootParticipant(directory) && !view;
      const layout = participant ? await dataset.layout(directory, signal) : view?.layout;
      const rawSessions = new Set<string>();
      for (const row of projected) {
        const entry = 'image' in row ? row.image : row;
        const member = entry.kind === 'file' ? dataset.member(entry) : undefined;
        const display = displayEntryLabel(entry);
        const label = counts.get(labelKey(entry))! > 1 ? entry.name : display;
        const role = displayFileType(entry) ?? describeEntry(entry);
        const description = [
          displayFileDetails(entry),
          role === label || role === 'file' ? '' : role,
        ].filter(Boolean);
        if (member && pathCounts.get(entry.relativePath)! > 1)
          description.push(member.source, member.id);
        const item = document.createElement('li');
        list.append(item);
        if ('image' in row) {
          item.append(this.#acquisition(row, dataset, label, description, signal));
        } else if (entry.kind === 'directory') {
          // Providers expose one merged logical directory for each path.
          const folder = document.createElement('details');
          const summary = document.createElement('summary');
          const contents = document.createElement('div');
          this.#labelRow(summary, label, description, entry);
          this.#enrichRow(summary, entry);
          const rawSession = participant ? entry.logical?.session : undefined;
          if (rawSession) rawSessions.add(rawSession);
          folder.append(summary, contents);
          item.append(folder);
          folder.addEventListener(
            'toggle',
            () => {
              if (folder.open && !contents.hasChildNodes())
                void this.#list(
                  dataset,
                  entry,
                  contents,
                  signal,
                  rawSession && layout ? { layout } : undefined,
                );
            },
            { signal },
          );
        } else {
          item.append(this.#fileRow(entry, member!, label, description, signal));
        }
      }
      if (participant && layout) {
        for (const [session, pipelines] of layout.sessions) {
          if (rawSessions.has(session)) continue;
          const entry = pipelines[0].branch;
          const contents = document.createElement('ul');
          contents.append(this.#pipelineGroup(dataset, pipelines, signal));
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          this.#labelRow(summary, session, ['Session · derivative sources'], entry);
          details.append(summary, contents);
          const item = document.createElement('li');
          item.append(details);
          list.append(item);
        }
        if (layout.sessionless.length)
          list.append(this.#pipelineGroup(dataset, layout.sessionless, signal, true));
        for (const issue of layout.issues) {
          const note = document.createElement('li');
          note.textContent = issue;
          list.append(note);
        }
      } else if (view && !view.sessionless && directory.logical?.session) {
        const pipelines = view.layout?.sessions.get(directory.logical.session);
        if (pipelines?.length) list.append(this.#pipelineGroup(dataset, pipelines, signal));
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

  #pipelineGroup(
    dataset: WebDataset,
    pipelines: readonly { name: string; branch: DirectoryEntry }[],
    signal: AbortSignal,
    sessionless = false,
  ) {
    const item = document.createElement('li');
    const group = document.createElement('details');
    const heading = document.createElement('summary');
    this.#labelRow(heading, sessionless ? 'Derivatives without a session' : 'Derivatives', [], {
      ...dataset.root,
      relativePath: 'derivatives',
      name: 'derivatives',
    });
    delete heading.dataset.path;
    heading.dataset.derivatives = '';
    const children = document.createElement('ul');
    group.append(heading, children);
    for (const { name, branch } of pipelines) {
      const row = document.createElement('li');
      const pipeline = document.createElement('details');
      const summary = document.createElement('summary');
      this.#labelRow(summary, name, ['Pipeline'], branch, 'settings-gear');
      summary.dataset.pipeline = name;
      delete summary.dataset.path;
      const contents = document.createElement('div');
      pipeline.append(summary, contents);
      row.append(pipeline);
      children.append(row);
      pipeline.addEventListener(
        'toggle',
        () => {
          if (pipeline.open && !contents.hasChildNodes())
            void this.#list(
              dataset,
              branch,
              contents,
              signal,
              sessionless ? { sessionless: true } : undefined,
            );
        },
        { signal },
      );
    }
    item.append(group);
    return item;
  }

  #enrich(entry: DirectoryEntry, render: (text: string, title: string) => void) {
    if (!descriptionPlan(entry, this.#options) || !this.#descriptions) return;
    const snapshot = this.#descriptions.request(entry);
    if (snapshot.status === 'unloaded') return;
    const key = entryKey(entry);
    const row = this.#descriptionRows.get(key) ?? { entry, render: [] };
    row.render.push(render);
    this.#descriptionRows.set(key, row);
    const description = snapshot.description;
    if (description)
      render(description.text, description.evidence.map(({ value }) => value).join('\n'));
  }

  #enrichRow(row: HTMLElement, entry: DirectoryEntry) {
    this.#enrich(entry, (text, title) => {
      const description = document.createElement('small');
      description.textContent = text;
      description.title = title;
      row.lastElementChild?.append(description);
    });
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
    this.#labelRow(button, label, description, entry, metadataOnly ? 'info' : undefined);
    if (metadataOnly) {
      button.dataset.metadataFor = entry.relativePath;
      delete button.dataset.path;
    }
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener(
      'click',
      () => this.#select(member, entry.datasetUri, button, metadataOnly),
      { signal },
    );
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
    const collection = acquisitionCollection(acquisition);
    this.#labelRow(
      summary,
      label,
      collection
        ? [displayFileDetails(image, [collection.entity]), collection.description].filter(Boolean)
        : description,
      image,
    );
    if (!collection) this.#enrichRow(summary, image);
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
        if (collection) {
          for (const member of acquisition.members)
            append(
              this.#fileRow(
                member,
                dataset.member(member),
                collection.entity === 'echo' ? displayEntryLabel(member) : 'Shared JSON',
                [],
                signal,
              ),
            );
          for (const variant of collection.variants) {
            append(
              this.#acquisition(variant, dataset, collection.variantLabel(variant), [], signal),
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
    iconOverride?: string,
  ) {
    row.classList.add('tree-row');
    row.dataset.path = entry.relativePath;
    row.title = entry.relativePath;
    const role = describeEntry(entry);
    const iconName =
      iconOverride ??
      (entry.kind === 'directory'
        ? (directoryIcons[role] ?? 'folder')
        : /\.nii(?:\.gz)?$/i.test(entry.name)
          ? 'imaging'
          : entry.name.endsWith('.json')
            ? 'json'
            : entry.name.endsWith('.tsv')
              ? 'list-flat'
              : entry.name.endsWith('.edf')
                ? 'pulse'
                : 'file');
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

  #select(scan: Member, datasetUri: string, button: HTMLButtonElement, metadataOnly: boolean) {
    this.#scan = scan;
    this.#scanDataset = datasetUri;
    this.#selected?.setAttribute('aria-pressed', 'false');
    this.#selected = button;
    button.setAttribute('aria-pressed', 'true');
    this.#get('#scan').textContent = scan.path.split('/').at(-1)!;
    this.dispatchEvent(
      new CustomEvent('bids-selection-change', {
        detail: { ...scan, datasetId: datasetUri },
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
      const { result, originals } = await dataset.inspect(scan, signal, this.#scanDataset);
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
      const bytes = await this.#dataset!.read(this.#scanDataset, member, 1024 * 1024, signal);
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
      const bytes = await this.#dataset!.read(this.#scanDataset, scan, imageLimit, signal);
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
