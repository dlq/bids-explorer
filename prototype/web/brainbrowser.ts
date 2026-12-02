interface BrainVolume {
  current_time: number;
  header: { time?: { space_length: number } };
}
interface BrainViewer {
  volumes: BrainVolume[];
  render(): void;
  redrawVolumes(): void;
  setDefaultPanelSize(width: number, height: number): void;
  setPanelSize(width: number, height: number, options: { scale_image: boolean }): void;
  loadDefaultColorMapFromFile(input: HTMLInputElement, cursor: string, callback: () => void): void;
  loadVolume(description: { type: 'nifti1'; nii_source: ArrayBuffer }, callback: () => void): void;
}
declare global {
  interface Window {
    BrainBrowser?: {
      VolumeViewer: { start(element: string, callback: (viewer: BrainViewer) => void): void };
    };
  }
}

export async function openBrainBrowser(bytes: ArrayBuffer, mount: HTMLElement) {
  const script = document.createElement('script');
  script.src = new URL('../vendor/brainbrowser.js', import.meta.url).href;
  await new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('BrainBrowser assets are missing. See the prototype setup guide.'));
    document.head.append(script);
  });
  const brain = window.BrainBrowser;
  if (!brain) throw new Error('BrainBrowser did not initialize.');

  const viewer = await new Promise<BrainViewer>((resolve) =>
    brain.VolumeViewer.start(mount.id, resolve),
  );
  const panelWidth = () => Math.max(1, Math.min(300, Math.floor(mount.clientWidth / 3) - 4));
  let width = panelWidth();
  viewer.setDefaultPanelSize(width, 220);
  const input = document.createElement('input');
  input.type = 'file';
  const colors = new DataTransfer();
  const grayscale = Array.from({ length: 256 }, (_, i) => {
    const value = i / 255;
    return `${value} ${value} ${value} 1`;
  }).join('\n');
  colors.items.add(new File([grayscale], 'grayscale.txt'));
  input.files = colors.files;
  await new Promise<void>((resolve) =>
    viewer.loadDefaultColorMapFromFile(input, '#ffce59', resolve),
  );
  await new Promise<void>((resolve) =>
    viewer.loadVolume({ type: 'nifti1', nii_source: bytes }, resolve),
  );
  viewer.render();
  let resizeTask: number | undefined;
  const scheduleResize = () => {
    window.clearTimeout(resizeTask);
    resizeTask = window.setTimeout(() => {
      const next = panelWidth();
      if (next !== width) {
        width = next;
        viewer.setPanelSize(width, 220, { scale_image: true });
      }
    });
  };
  new ResizeObserver(scheduleResize).observe(mount);
  window.addEventListener('resize', scheduleResize);
  const volume = viewer.volumes[0];
  return {
    frames: volume.header.time?.space_length ?? 1,
    selectFrame(frame: number) {
      volume.current_time = frame;
      viewer.redrawVolumes();
    },
  };
}
