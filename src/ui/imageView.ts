import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { DirectoryEntry } from '../core/directory';
import type { InheritanceResult } from '../core/inheritance';
import { interpretEntry } from '../core/entities';
import { displayEntryLabel, displayFileDetails } from '../core/treeDescriptions';
import { entryArchiveUri } from '../core/archiveUri';
import type { ImageState } from '../webview/imageViewTypes';

interface ImageSession {
  panel: vscode.WebviewPanel;
  entry: DirectoryEntry;
  token: string;
  state?: ImageState;
  imageReady?: boolean;
  pendingTiming?: { starts: unknown; step: unknown; units: unknown };
  metadata: {
    label: string;
    value: string;
    sourceUri: string;
    pointer: string;
    rawValue: string;
  }[];
  metadataStatus: string;
  sources: DirectoryEntry[];
  controller: AbortController;
}

/** A native, movable workbench view; the last selected image remains selected during sidebar focus. */
export class ImageView implements vscode.WebviewViewProvider, vscode.Disposable {
  private view?: vscode.WebviewView;
  private readonly sessions = new Map<vscode.WebviewPanel, ImageSession>();
  private selected?: ImageSession;
  private publishedSignal?: ImageState['signal'];
  private publishedTarget = '';
  constructor(
    private readonly extension: vscode.Uri,
    private readonly load: (
      entry: DirectoryEntry,
      signal: AbortSignal,
    ) => Promise<InheritanceResult>,
  ) {}
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.publishedTarget = '';
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extension, 'media'),
        vscode.Uri.joinPath(this.extension, 'out', 'browser'),
      ],
    };
    const resource = (path: string[]) =>
      view.webview.asWebviewUri(vscode.Uri.joinPath(this.extension, ...path)).toString();
    const nonce = randomBytes(16).toString('hex');
    view.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${view.webview.cspSource}; base-uri 'none'; form-action 'none';"><link rel="stylesheet" href="${resource(['media', 'imageView.css'])}"><title>Imaging</title></head><body>
<p id="empty">Open an image from BIDS to see its information and controls.</p>
<main hidden><section aria-labelledby="acquisition-title"><h2 id="acquisition-title">Acquisition</h2><p id="acquisition"></p><p id="context" class="hint"></p><p id="status" role="status"></p></section>
<section aria-labelledby="parameters-title"><h2 id="parameters-title">Scan parameters</h2><p class="hint">From the NIfTI header</p><dl id="scan-information" class="scan-summary"></dl><p id="metadata-status" class="hint" role="status"></p><dl id="metadata" class="scan-summary"></dl><button id="inspect" class="secondary-action" type="button">Inspect all metadata</button></section>
<section aria-labelledby="view-title"><h2 id="view-title">Viewing controls</h2>
<fieldset id="controls" disabled><legend class="sr-only">Image display</legend>
<label>Layout<select id="layout"><option value="quad">Three planes + 3D</option><option value="multiplanar">Three planes</option><option value="volume">3D volume</option><option value="lightbox">Lightbox</option><option value="axial">Axial</option><option value="coronal">Coronal</option><option value="sagittal">Sagittal</option></select></label>
<label>Slice orientation<select id="orientation"><option value="neurological">Neurological (left on left)</option><option value="radiological">Radiological (left on right)</option></select></label>
<fieldset id="lightbox-controls" hidden><legend>Lightbox slices</legend>
<label>Plane<select id="lightbox-plane"><option value="axial">Axial</option><option value="coronal">Coronal</option><option value="sagittal">Sagittal</option></select></label>
<p id="lightbox-range" class="hint"></p>
<div class="slice-range"><label>First slice<input id="lightbox-first" type="number" min="0" step="1"></label><label>Last slice<input id="lightbox-last" type="number" min="0" step="1"></label>
<label>Spacing<input id="lightbox-step" type="number" min="1" step="1" aria-label="Spacing in slices"></label></div>
<div class="action-row"><button id="apply-lightbox" type="button">Apply slice range</button><p id="lightbox-status" class="hint" role="status"></p></div></fieldset>
<fieldset id="volume-display" hidden><legend>3D display</legend>
<label>Volume view<select id="volume-mode"><option value="full">Full volume</option><option value="cutaway">Crosshair cutaway</option></select></label>
<div id="cutaway-corner" hidden><p class="hint">Choose the corner to remove. The three cuts follow the crosshair.</p>
<label>Left or right<select id="cutaway-x"><option value="right">Right</option><option value="left">Left</option></select></label>
<label>Anterior or posterior<select id="cutaway-y"><option value="anterior">Anterior</option><option value="posterior">Posterior</option></select></label>
<label>Superior or inferior<select id="cutaway-z"><option value="superior">Superior</option><option value="inferior">Inferior</option></select></label></div></fieldset>
<div id="volume-control" hidden><label>Volume <output id="frame-value">1</output><input id="frame" type="range" min="1" value="1" max="1" disabled></label><div class="action-row"><button id="play" type="button" disabled>Play</button><button id="pause" type="button" disabled>Pause</button></div><label>Playback speed (volumes/s)<select id="playback-rate"><option value="1">1</option><option value="2">2</option><option value="5" selected>5</option><option value="10">10</option></select></label><p class="hint">Stops at the last volume.</p></div>
<section id="voxel-signal" hidden aria-labelledby="signal-title"><h3 id="signal-title">Signal at crosshair</h3><canvas id="signal-plot" tabindex="0" role="img" aria-label="Voxel signal across volumes"></canvas><p id="signal-axis" class="hint"></p><output id="signal-current"></output><p id="signal-coverage" class="hint"></p></section>
<details id="position-details"><summary>Position and voxel value</summary><div class="position-readout"><output id="position" aria-live="polite"></output><p id="voxel-value"></p></div><label class="check"><input id="crosshair" type="checkbox" checked>Show crosshair</label><fieldset><legend>Move crosshair by one voxel</legend><div class="axis-buttons">${['X', 'Y', 'Z'].map((axis) => `<button type="button" data-axis="${axis.toLowerCase()}" data-step="-1" aria-label="Decrease ${axis} by one voxel">${axis} −</button><button type="button" data-axis="${axis.toLowerCase()}" data-step="1" aria-label="Increase ${axis} by one voxel">${axis} +</button>`).join('')}</div></fieldset>
<label>Coordinate type<select id="position-space"><option value="voxel">Voxel indices (zero-based, RAS)</option><option value="physical">Physical image coordinates</option></select></label>
<p class="hint" id="position-transform"></p><div class="coordinate-fields">${['X', 'Y', 'Z'].map((axis) => `<label>${axis}<input type="number" step="any" id="position-${axis.toLowerCase()}"></label>`).join('')}</div>
<button id="go-to-position" type="button">Go to position</button><p id="position-error" role="status"></p></details>
<fieldset class="control-group"><legend>Appearance</legend>
<label>Colour map<select id="colormap"><option value="gray">Grayscale</option><option value="viridis">Viridis</option><option value="hot">Hot</option></select></label>
<div class="pair"><label>Intensity minimum<input id="minimum" type="number" step="any"></label><label>Intensity maximum<input id="maximum" type="number" step="any"></label></div><button id="window" type="button">Apply intensity window</button><p id="control-error" role="alert"></p></fieldset>
<button id="reset" class="secondary-action" type="button">Reset display</button></fieldset></section>
<details class="metadata-disclosure"><summary>More image information</summary><p class="hint">From the NIfTI header</p><dl id="information"></dl></details>
<details id="related-files" class="metadata-disclosure" hidden><summary>Related files</summary><div id="related"></div></details>
<details class="metadata-disclosure"><summary>Source details</summary><div class="source-content"><dl><dt>Image location</dt><dd id="source"></dd></dl><div id="provenance"></div></div></details></main>
<script nonce="${nonce}" type="module" src="${resource(['out', 'browser', 'webview', 'imageViewClient.js'])}"></script></body></html>`;
    view.webview.onDidReceiveMessage(
      (message: { type?: string; target?: string; index?: number; control?: unknown }) => {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'ready') {
          this.publish();
          return;
        }
        const session = this.selected;
        if (!session || message.target !== session.token) return;
        if (message.type === 'control')
          void session.panel.webview.postMessage({
            type: 'imageControl',
            control: message.control,
          });
        if (message.type === 'inspect')
          void vscode.commands.executeCommand('bidsExplorer.inspectMetadata', {
            type: 'entry',
            entry: session.entry,
          });
        if (
          message.type === 'source' &&
          Number.isInteger(message.index) &&
          message.index! >= 0 &&
          message.index! < session.sources.length
        )
          void vscode.commands.executeCommand('bidsExplorer.openFile', {
            type: 'entry',
            entry: session.sources[message.index!],
          });
      },
    );
    view.onDidChangeVisibility(() => this.publish());
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
    });
  }
  attach(panel: vscode.WebviewPanel, entry: DirectoryEntry, empty: boolean): void {
    const session: ImageSession = {
      panel,
      entry,
      token: randomBytes(16).toString('hex'),
      metadata: [],
      metadataStatus: empty
        ? 'Empty image placeholder; no image data.'
        : 'Metadata loads when the Imaging view is shown.',
      state: empty
        ? {
            status: 'No image data: empty placeholder.',
            previewFrames: 0,
            loadedFrames: 0,
            position: 'No voxel data.',
            navigationEnabled: false,
            information: [],
            display: {
              layout: 'quad',
              colormap: 'gray',
              minimum: 0,
              maximum: 1,
              crosshair: true,
              frame: 1,
            },
          }
        : undefined,
      sources: [],
      controller: new AbortController(),
    };
    this.sessions.set(panel, session);
    panel.webview.onDidReceiveMessage((message: ImageState & { type?: string }) => {
      if (message.type === 'imageReady') {
        session.imageReady = true;
        this.sendTiming(session);
        return;
      }
      if (message.type === 'showImageControls') {
        this.select(panel);
        void vscode.commands.executeCommand('bidsExplorer.imageControls.focus');
        return;
      }
      if (message.type !== 'imageState') return;
      session.state = { ...message, signal: message.signal ?? session.state?.signal };
      if (this.selected === session) this.publish();
    });
    panel.onDidChangeViewState(() => {
      if (panel.active) this.select(panel);
    });
    panel.onDidDispose(() => {
      session.controller.abort();
      this.sessions.delete(panel);
      if (this.selected === session) {
        this.selected = [...this.sessions.values()].find((item) => item.panel.visible);
        this.publish();
      }
    });
    this.select(panel);
  }
  select(panel: vscode.WebviewPanel, entry?: DirectoryEntry): void {
    const session = this.sessions.get(panel);
    if (session) {
      if (
        entry &&
        (entry.datasetUri !== session.entry.datasetUri ||
          entry.relativePath !== session.entry.relativePath ||
          entry.uri !== session.entry.uri)
      ) {
        session.controller.abort();
        session.controller = new AbortController();
        session.entry = entry;
        session.token = randomBytes(16).toString('hex');
        session.pendingTiming = undefined;
        session.metadata = [];
        session.sources = [];
        session.metadataStatus = 'Metadata loads when the Imaging view is shown.';
      }
      this.selected = session;
      this.publish();
    }
  }
  private publish(): void {
    if (!this.view?.visible) return;
    const session = this.selected;
    if (!session) {
      this.publishedTarget = '';
      this.publishedSignal = undefined;
      void this.view.webview.postMessage({ type: 'image', image: null });
      return;
    }
    if (session.metadataStatus === 'Metadata loads when the Imaging view is shown.') {
      session.metadataStatus = 'Reading applicable JSON metadata…';
      void this.loadMetadata(session);
    }
    const model = interpretEntry(session.entry);
    const context = ['sub', 'ses'].flatMap((key) => {
      const entity = model.entities.find(
        (entity) => entity.key === key && entity.status === 'resolved',
      );
      return entity ? [`${key === 'sub' ? 'Participant' : 'Session'} ${entity.value}`] : [];
    });
    context.push(
      model.scope?.kind === 'pipeline'
        ? `Derivative · ${model.scope.pipelineName}`
        : 'Dataset: ' + session.entry.datasetUri.split('/').pop(),
    );
    const signal = session.state?.signal;
    const signalUpdate = this.publishedTarget !== session.token || this.publishedSignal !== signal;
    this.publishedTarget = session.token;
    this.publishedSignal = signal;
    const state = session.state ? { ...session.state, signal: undefined } : undefined;
    void this.view.webview.postMessage({
      type: 'image',
      image: {
        target: session.token,
        name: displayEntryLabel(session.entry),
        details: displayFileDetails(session.entry),
        context: context.join(' · '),
        source: session.entry.archive ? entryArchiveUri(session.entry) : session.entry.uri,
        state: session.state ? state : undefined,
        ...(signalUpdate ? { signal: signal ?? null } : {}),
        metadata: session.metadata,
        metadataStatus: session.metadataStatus,
        related: session.sources.map((entry, index) => ({
          index,
          name: entry.relativePath,
          uri: entry.archive ? entryArchiveUri(entry) : entry.uri,
        })),
      },
    });
  }
  // Metadata may finish before the image webview has installed its control listener.
  private sendTiming(session: ImageSession): void {
    if (!session.imageReady || !session.pendingTiming) return;
    const value = session.pendingTiming;
    session.pendingTiming = undefined;
    void session.panel.webview.postMessage({
      type: 'imageControl',
      control: { action: 'signalTiming', value },
    });
  }
  private async loadMetadata(session: ImageSession): Promise<void> {
    const controller = session.controller;
    try {
      const result = await this.load(session.entry, controller.signal);
      controller.signal.throwIfAborted();
      session.metadataStatus =
        result.status === 'resolved'
          ? result.fields.length
            ? 'Applicable JSON values, including inheritance.'
            : 'No applicable JSON values recorded.'
          : `Values withheld: ${result.issues.join(' ').slice(0, 1000) || 'Metadata coverage is incomplete or ambiguous.'}`;
      const value = (key: string) => {
        const field =
          result.status === 'resolved'
            ? result.fields.find((field) => field.key === key)?.value
            : undefined;
        return field ? (JSON.parse(field.valueText) as unknown) : undefined;
      };
      session.pendingTiming = {
        starts: value('VolumeTiming') ?? value('FrameTimesStart'),
        step: value('RepetitionTime'),
        units: value('Units'),
      };
      this.sendTiming(session);
      const labels = new Map([
        ['RepetitionTime', 'TR (s)'],
        ['EchoTime', 'TE (s)'],
        ['FlipAngle', 'Flip angle (degrees)'],
        ['PhaseEncodingDirection', 'Phase encoding (voxel axis)'],
        ['TaskName', 'Task name'],
        ['AcquisitionDuration', 'Acquisition duration (s)'],
        ['Manufacturer', 'Manufacturer'],
        ['MagneticFieldStrength', 'Field strength (T)'],
      ]);
      session.metadata = [...labels].flatMap(([key, label]) => {
        const field = result.fields.find((field) => field.key === key)?.value;
        if (!field) return [];
        let value = field.type === 'string' ? String(JSON.parse(field.valueText)) : field.valueText;
        if (
          key === 'EchoTime' &&
          field.type === 'number' &&
          Number.isFinite(Number(field.valueText) * 1000)
        ) {
          label = 'TE (ms)';
          value = String(Number((Number(field.valueText) * 1000).toPrecision(6)));
        }
        return [
          {
            label,
            value: value.slice(0, 1000) + (value.length > 1000 ? '…' : ''),
            sourceUri: field.sourceUri,
            pointer: field.pointer,
            rawValue:
              field.valueText.slice(0, 1000) +
              (field.valueText.length > 1000 ? '… (shortened; open original JSON)' : ''),
          },
        ];
      });
      session.sources = [
        ...new Map(
          [
            ...result.sources.map((source) => source.entry),
            ...result.related.flatMap((related) =>
              related.status === 'resolved' && related.selected ? [related.selected] : [],
            ),
          ].map((entry) => [entry.uri, entry]),
        ).values(),
      ].slice(0, 100);
    } catch (error) {
      if (controller.signal.aborted) return;
      session.metadataStatus = `Metadata unavailable: ${String(error).slice(0, 1000)}`;
    }
    if (this.selected === session) this.publish();
  }
  dispose(): void {
    for (const session of this.sessions.values()) session.controller.abort();
    this.sessions.clear();
    this.selected = undefined;
    this.publishedSignal = undefined;
  }
}
