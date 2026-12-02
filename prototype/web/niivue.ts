import { Niivue, NVImage, MULTIPLANAR_TYPE, SLICE_TYPE, SHOW_RENDER } from '@niivue/niivue';

export async function openNiiVue(bytes: ArrayBuffer, name: string, mount: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.className = 'niivue';
  mount.append(canvas);
  const viewer = new Niivue({
    backColor: [0.04, 0.06, 0.09, 1],
    multiplanarLayout: MULTIPLANAR_TYPE.ROW,
    sliceType: SLICE_TYPE.MULTIPLANAR,
    multiplanarShowRender: SHOW_RENDER.NEVER,
    dragAndDropEnabled: false,
  });
  await viewer.attachToCanvas(canvas);
  const image = await NVImage.loadFromFile({ file: new File([bytes], name) });
  viewer.addVolume(image);
  return {
    frames: image.nFrame4D ?? 1,
    selectFrame(frame: number) {
      viewer.setFrame4D(image.id, frame);
    },
  };
}
