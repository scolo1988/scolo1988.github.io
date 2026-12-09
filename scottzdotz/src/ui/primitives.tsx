import {
  ActionIcon,
  ColorInput,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { isHexColor } from '../engine/color';

export function Hint({ text }: { text: string }) {
  return (
    <Tooltip label={text} multiline w={240} withArrow events={{ hover: true, focus: true, touch: true }}>
      <ActionIcon variant="subtle" color="gray" size={16} radius="xl" aria-label="More info" fz={10}>
        ?
      </ActionIcon>
    </Tooltip>
  );
}

export function FieldLabel({ label, tip }: { label: ReactNode; tip?: string }) {
  return (
    <Group gap={4} wrap="nowrap" component="span">
      <Text span size="xs" fw={500} c="dimmed">
        {label}
      </Text>
      {tip && <Hint text={tip} />}
    </Group>
  );
}

interface SliderFieldProps {
  label: string;
  tip?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}

export function SliderField({ label, tip, value, min, max, step, format, onChange }: SliderFieldProps) {
  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <FieldLabel label={label} tip={tip} />
        <Text size="xs" c="dimmed" className="tabular">
          {format ? format(value) : value}
        </Text>
      </Group>
      <Slider size="sm" value={value} min={min} max={max} step={step} onChange={onChange} label={null} aria-label={label} />
    </Stack>
  );
}

interface CommitNumberProps {
  label: string;
  tip?: string;
  value: number;
  min?: number;
  max?: number;
  decimals?: number;
  suffix?: string;
  onCommit: (v: number) => void;
}

/** Number field that applies on blur or Enter, so half-typed values never reach the engine. */
export function CommitNumber({ label, tip, value, min, max, decimals = 2, suffix, onCommit }: CommitNumberProps) {
  const [draft, setDraft] = useState<string | number | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = typeof draft === 'number' ? draft : parseFloat(draft);
    setDraft(null);
    if (!Number.isFinite(n)) return;
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <NumberInput
      size="xs"
      label={<FieldLabel label={label} tip={tip} />}
      value={draft ?? value}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
      decimalScale={decimals}
      hideControls
      clampBehavior="none"
      rightSection={suffix ? <Text size="xs" c="dimmed">{suffix}</Text> : undefined}
      rightSectionWidth={suffix ? 36 : undefined}
      className="tabular"
    />
  );
}

export function SwitchField({
  label,
  tip,
  checked,
  onChange,
}: {
  label: string;
  tip?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Group gap={4} wrap="nowrap">
        <Text size="sm">{label}</Text>
        {tip && <Hint text={tip} />}
      </Group>
      <Switch size="sm" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} aria-label={label} />
    </Group>
  );
}

export function ColorField({
  label,
  tip,
  value,
  onChange,
}: {
  label: string;
  tip?: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <ColorInput
      size="xs"
      label={<FieldLabel label={label} tip={tip} />}
      format="hex"
      value={draft ?? value}
      onChange={(v) => {
        setDraft(v);
        if (isHexColor(v)) onChange(v.toLowerCase());
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export interface Option<T> {
  value: T;
  label: string;
  disabled?: boolean;
}

export function Choice<T extends string | number>({
  label,
  tip,
  value,
  options,
  onChange,
}: {
  label?: string;
  tip?: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  return (
    <Stack gap={4}>
      {label && <FieldLabel label={label} tip={tip} />}
      <SegmentedControl
        size="xs"
        fullWidth
        value={String(value)}
        data={options.map((o) => ({ value: String(o.value), label: o.label, disabled: o.disabled }))}
        onChange={(v) => {
          const picked = options.find((o) => String(o.value) === v);
          if (picked) onChange(picked.value);
        }}
        aria-label={label}
      />
    </Stack>
  );
}

export function SelectField<T extends string>({
  label,
  tip,
  value,
  options,
  onChange,
}: {
  label: string;
  tip?: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  return (
    <Select
      size="xs"
      label={<FieldLabel label={label} tip={tip} />}
      value={value}
      data={options.map((o) => ({ value: o.value, label: o.label }))}
      onChange={(v) => v !== null && onChange(v as T)}
      allowDeselect={false}
      comboboxProps={{ withinPortal: true }}
    />
  );
}

export function PanelTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" lts={0.5}>
        {children}
      </Text>
      {right}
    </Group>
  );
}

export const percent = (v: number) => `${Math.round(v * 100)}%`;
export const signedPercent = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
