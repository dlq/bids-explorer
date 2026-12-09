import './bids-explorer.js';
import { folderProvider } from './folder-provider.js';
import { syntheticProvider } from './synthetic.js';

const explorer = document.querySelector('bids-explorer')!;
const picker = document.querySelector<HTMLInputElement>('#dataset-folder')!;
const status = document.querySelector('#folder-status')!;
let request: AbortController | undefined;
explorer.derivativeProviders = [syntheticProvider(true)];
explorer.descriptionOptions = { participantColumn: 'label', sessionColumn: 'label' };
explorer.provider = syntheticProvider();

async function pickFolder() {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  const files = Array.from(picker.files ?? []);
  picker.value = '';
  if (!files.length) return;
  status.textContent = 'Reading folder listing…';
  try {
    const provider = await folderProvider(files, signal);
    signal.throwIfAborted();
    explorer.derivativeProviders = [];
    explorer.descriptionOptions = { participantColumn: '', sessionColumn: '' };
    explorer.provider = provider;
    status.textContent = '';
  } catch (error) {
    if (!signal.aborted) status.textContent = String(error);
  }
}
picker.addEventListener('change', () => {
  void pickFolder();
});

document.querySelector('#synthetic')!.addEventListener('click', () => {
  request?.abort();
  explorer.provider = syntheticProvider();
  explorer.derivativeProviders = [syntheticProvider(true)];
  explorer.descriptionOptions = { participantColumn: 'label', sessionColumn: 'label' };
  status.textContent = '';
});
