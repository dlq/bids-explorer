import { isRecognizedBidsEntry } from '../../src/core/directory.js';
import { imageLimit, inspectMetadata, readMember } from './provider.js';
import type { DatasetProvider, Member } from './provider.js';

const template = document.createElement('template');
template.innerHTML = `
  <header><h2>BIDS Explorer</h2><span id="dataset"></span></header>
  <div class="layout">
    <nav aria-label="Dataset files"><h3>Dataset files</h3><div id="tree"></div></nav>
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
    this.#get('#backend').addEventListener('change', () => this.#openScan());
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

  disconnectedCallback() {
    this.#cancel();
  }

  #get<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.#shadow.querySelector<T>(selector)!;
  }

  #cancel() {
    this.#session?.abort();
    this.#metadataRequest?.abort();
    this.#imageRequest?.abort();
    this.#get('#viewer').replaceChildren();
  }

  #loadDataset() {
    this.#cancel();
    this.#scan = undefined;
    this.#selected = undefined;
    this.#get('#scan').textContent = 'Select a scan';
    this.#get('#image-status').textContent = '';
    this.#get('#metadata').textContent = 'Select a scan to inspect its metadata.';
    this.#get('#dataset').textContent = this.#provider?.name ?? '';
    const tree = this.#get('#tree');
    if (!this.#provider) {
      tree.textContent = 'Connect a dataset provider.';
      return;
    }
    this.#session = new AbortController();
    void this.#list(this.#provider, '', tree, this.#session.signal);
  }

  async #list(
    provider: DatasetProvider,
    path: string,
    container: HTMLElement,
    signal: AbortSignal,
  ) {
    container.textContent = 'Loading files…';
    try {
      const { members, coverage } = await provider.list(path, signal);
      signal.throwIfAborted();
      const list = document.createElement('ul');
      const visible = members.filter((member) => {
        if (member.kind === 'file' && !/\.nii(?:\.gz)?$/i.test(member.path)) return false;
        return isRecognizedBidsEntry({
          datasetUri: provider.id,
          uri: member.id,
          name: member.path.split('/').at(-1)!,
          relativePath: member.path,
          kind: member.kind,
        });
      });
      const counts = new Map<string, number>();
      for (const member of visible) counts.set(member.path, (counts.get(member.path) ?? 0) + 1);
      for (const member of visible) {
        const label = member.path.split('/').at(-1)!;
        const item = document.createElement('li');
        list.append(item);
        if (member.kind === 'directory') {
          // Providers expose one merged logical directory for each path.
          const folder = document.createElement('details');
          const summary = document.createElement('summary');
          const contents = document.createElement('div');
          summary.textContent = label;
          folder.append(summary, contents);
          item.append(folder);
          folder.addEventListener(
            'toggle',
            () => {
              if (folder.open && !contents.hasChildNodes())
                void this.#list(provider, member.path, contents, signal);
            },
            { signal },
          );
        } else {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent =
            counts.get(member.path)! > 1 ? `${label} · ${member.source} (${member.id})` : label;
          button.title = member.path;
          button.setAttribute('aria-pressed', 'false');
          button.addEventListener('click', () => this.#select(member, button), { signal });
          item.append(button);
        }
      }
      container.replaceChildren(list);
      if (!list.childElementCount || coverage === 'incomplete') {
        const note = document.createElement('p');
        note.textContent =
          coverage === 'incomplete'
            ? 'Directory listing is incomplete.'
            : 'No scans or folders to show.';
        container.append(note);
      }
    } catch (error) {
      if (!signal.aborted) container.textContent = `Could not list files. ${String(error)}`;
    }
  }

  #select(scan: Member, button: HTMLButtonElement) {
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
    void this.#showMetadata(this.#provider!, scan);
    void this.#openScan();
  }

  async #showMetadata(provider: DatasetProvider, scan: Member) {
    this.#metadataRequest?.abort();
    this.#metadataRequest = new AbortController();
    const { signal } = this.#metadataRequest;
    const panel = this.#get('#metadata');
    panel.textContent = 'Resolving metadata…';
    try {
      const { result, originals } = await inspectMetadata(provider, scan, signal);
      signal.throwIfAborted();
      panel.replaceChildren();
      const note = document.createElement('p');
      note.textContent = `Scan source: ${scan.source} (revision ${scan.revision})`;
      panel.append(note);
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
        row.insertCell().textContent = field.value.valueText;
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

  async #openScan() {
    this.#imageRequest?.abort();
    this.#imageRequest = new AbortController();
    const { signal } = this.#imageRequest;
    const viewer = this.#get('#viewer');
    const status = this.#get('#image-status');
    viewer.replaceChildren();
    if (!this.#scan || !this.#provider) return;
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
