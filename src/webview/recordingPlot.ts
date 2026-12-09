import type { RecordingDisplayGroup } from '../core/recordingDisplay';
import { eventsInWindow } from '../core/recordingEvents.js';
import type { RecordingEvent } from '../core/recordingMetadataTypes';
import type { RecordingWindow } from '../core/recordingTypes';

interface RecordingPlotOptions {
  readonly windowData: RecordingWindow;
  readonly stacked: boolean;
  readonly shadeEvents: boolean;
  readonly events: readonly RecordingEvent[];
  readonly amplitudeGain: number;
  readonly recordedBad: (label: string) => boolean;
}

/** Draw a supplied window with current theme colours; the controller owns source IO and state. */
export function drawRecordingPlot(
  canvas: HTMLCanvasElement,
  group: RecordingDisplayGroup,
  options: RecordingPlotOptions,
): void {
  const { windowData, stacked, shadeEvents, events, amplitudeGain, recordedBad } = options;
  const ratio = window.devicePixelRatio || 1,
    w = Math.max(200, canvas.clientWidth),
    rowHeight = stacked ? 64 : 140,
    top = 8,
    bottom = top + group.channels.length * rowHeight,
    h = bottom + 30;
  canvas.style.height = h + 'px';
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const style = getComputedStyle(document.body),
    left = parseFloat(style.getPropertyValue('--recording-axis-left')),
    right = w - parseFloat(style.getPropertyValue('--recording-axis-right'));
  const xAt = (time: number) =>
    left +
    ((time - windowData.startSeconds) / (windowData.endSeconds - windowData.startSeconds)) *
      (right - left);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  if (shadeEvents) {
    ctx.fillStyle = ctx.strokeStyle =
      style.getPropertyValue('--vscode-charts-orange').trim() || '#d77a2a';
    for (const event of eventsInWindow(
      events,
      windowData.startSeconds,
      windowData.endSeconds,
    ).slice(0, 200)) {
      if (event.duration !== undefined && event.duration > 0) {
        ctx.globalAlpha = 0.14;
        ctx.fillRect(
          xAt(Math.max(windowData.startSeconds, event.onset!)),
          top,
          xAt(Math.min(windowData.endSeconds, event.onset! + event.duration)) -
            xAt(Math.max(windowData.startSeconds, event.onset!)),
          bottom - top,
        );
      }
      if (event.onset! >= windowData.startSeconds) {
        ctx.globalAlpha = 0.7;
        ctx.setLineDash(event.duration === undefined ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(xAt(event.onset!), top);
        ctx.lineTo(xAt(event.onset!), bottom);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.font = '12px sans-serif';
  group.channels.forEach(({ trace, factor }, index) => {
    const center = top + rowHeight * (index + 0.5),
      half = rowHeight * 0.42;
    ctx.strokeStyle = style.getPropertyValue('--vscode-panel-border').trim() || '#888888';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, center);
    ctx.lineTo(right, center);
    ctx.stroke();
    ctx.fillStyle = style.getPropertyValue('--vscode-foreground').trim() || '#888888';
    ctx.textAlign = 'right';
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, center - 16, left - 6, 32);
    ctx.clip();
    ctx.fillText(
      (trace.label || 'Unnamed') + (recordedBad(trace.label) ? ' [bad]' : ''),
      left - 8,
      center + 4,
    );
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, center - half, right - left, 2 * half);
    ctx.clip();
    ctx.strokeStyle = recordedBad(trace.label)
      ? style.getPropertyValue('--vscode-charts-purple').trim() || '#aa6cde'
      : style.getPropertyValue('--vscode-charts-blue').trim() || '#3794ff';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    trace.points.forEach((point, i) => {
      const x = xAt(point.timeSeconds),
        y = center - ((point.value * factor) / group.extent) * amplitudeGain * half;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
    // One labelled half-range scale bar per channel, using the group's shared physical scale.
    ctx.strokeStyle = style.getPropertyValue('--vscode-foreground').trim() || '#888888';
    ctx.beginPath();
    ctx.moveTo(right - 6, center);
    ctx.lineTo(right - 6, center - half);
    ctx.moveTo(right - 10, center - half);
    ctx.lineTo(right - 2, center - half);
    ctx.stroke();
  });
  ctx.fillStyle = style.getPropertyValue('--vscode-foreground').trim() || '#888888';
  for (let tick = 0; tick <= 4; tick++) {
    const x = left + ((right - left) * tick) / 4;
    ctx.textAlign = tick === 0 ? 'left' : tick === 4 ? 'right' : 'center';
    ctx.fillText(
      (
        windowData.startSeconds +
        ((windowData.endSeconds - windowData.startSeconds) * tick) / 4
      ).toFixed(2) + ' s',
      x,
      h - 7,
    );
  }
}
