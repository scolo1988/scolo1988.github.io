import { Button, Group, Modal, SegmentedControl, Text } from '@mantine/core';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clamp, fitRatio, FULL, resize, type Corner } from '../state/crop';
import type { Crop, LoadedImage } from '../state/image';

type Drag = { mode: 'move' | Corner; px: number; py: number; start: Crop; boxW: number; boxH: number };

interface Props {
  opened: boolean;
  image: LoadedImage;
  /** Canvas width / height, offered as a preset. */
  canvasAspect: number;
  onClose: () => void;
  onApply: (crop: Crop | null) => void;
}

export function CropModal({ opened, image, canvasAspect, onClose, onApply }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [crop, setCrop] = useState<Crop>(image.crop ?? FULL);
  const [aspect, setAspect] = useState('free');
  const drag = useRef<Drag | null>(null);
  const imgAspect = image.sourceWidth / image.sourceHeight;

  const presets: Record<string, number> = { canvas: canvasAspect, '1:1': 1, '3:4': 3 / 4, '4:3': 4 / 3, '2:3': 2 / 3, '3:2': 3 / 2 };
  // Aspect presets are in real proportions; the crop is in fractions of the image.
  const ratio = aspect === 'free' ? null : presets[aspect] / imgAspect;

  useEffect(() => {
    if (!opened) return;
    setCrop(image.crop ?? FULL);
    setAspect('free');
  }, [opened, image]);

  // Draw once the modal has mounted the canvas.
  const drawSource = useCallback(
    (el: HTMLCanvasElement | null) => {
      canvasRef.current = el;
      if (!el) return;
      el.width = image.source.width;
      el.height = image.source.height;
      el.getContext('2d')!.drawImage(image.source, 0, 0);
    },
    [image],
  );

  const begin = (mode: Drag['mode']) => (e: ReactPointerEvent) => {
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, px: e.clientX, py: e.clientY, start: crop, boxW: box.width, boxH: box.height };
  };

  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) / d.boxW;
    const dy = (e.clientY - d.py) / d.boxH;
    if (d.mode === 'move') {
      setCrop({ ...d.start, x: clamp(d.start.x + dx, 0, 1 - d.start.w), y: clamp(d.start.y + dy, 0, 1 - d.start.h) });
    } else {
      setCrop(resize(d.start, d.mode, dx, dy, ratio));
    }
  };

  const end = () => {
    drag.current = null;
  };

  const chooseAspect = (v: string) => {
    setAspect(v);
    if (v !== 'free') setCrop(fitRatio(presets[v] / imgAspect, crop));
  };

  const px = (f: number, total: number) => Math.round(f * total).toLocaleString();
  const pct = (v: number) => `${v * 100}%`;

  return (
    <Modal opened={opened} onClose={onClose} title="Crop photo" size="xl" centered>
      <SegmentedControl
        size="xs"
        fullWidth
        mb="sm"
        value={aspect}
        onChange={chooseAspect}
        data={[
          { value: 'free', label: 'Free' },
          { value: 'canvas', label: 'Canvas' },
          { value: '1:1', label: '1:1' },
          { value: '3:4', label: '3:4' },
          { value: '4:3', label: '4:3' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
        ]}
      />
      <div className="crop-wrap checkerboard">
        <div className="crop-stage">
          <canvas ref={drawSource} className="crop-image" />
          <div
            className="crop-box"
            style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}
            onPointerDown={begin('move')}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          >
            <span className="crop-thirds" />
            {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
              <span
                key={c}
                className="crop-handle"
                data-corner={c}
                onPointerDown={begin(c)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
              />
            ))}
          </div>
        </div>
      </div>
      <Group mt="md" gap="xs">
        <Text size="xs" c="dimmed" className="tabular">
          {px(crop.w, image.sourceWidth)} × {px(crop.h, image.sourceHeight)} px
        </Text>
        <Button
          variant="subtle"
          size="xs"
          ml="auto"
          onClick={() => {
            setAspect('free');
            setCrop(FULL);
          }}
        >
          Reset
        </Button>
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => {
            onApply(crop.w >= 0.999 && crop.h >= 0.999 ? null : crop);
            onClose();
          }}
        >
          Apply crop
        </Button>
      </Group>
    </Modal>
  );
}
