import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { type CitySpec, rollCitySpec } from '@dnd/shared';
import { SpecEditor } from './SpecEditor';

const base = (): CitySpec => rollCitySpec({}, 3);

function setup(spec = base()) {
  const onChange = vi.fn();
  const onReroll = vi.fn();
  render(<SpecEditor spec={spec} onChange={onChange} onReroll={onReroll} />);
  return { spec, onChange, onReroll };
}

describe('SpecEditor', () => {
  it('shows the rolled values', () => {
    const { spec } = setup();
    expect(screen.getByLabelText('Name')).toHaveValue(spec.name);
    expect(screen.getByLabelText('Known for')).toHaveValue(spec.hook);
    expect(screen.getByLabelText('Climate')).toHaveValue(spec.climate);
    expect(screen.getByLabelText('District 1 name')).toHaveValue(spec.districts[0]!.name);
  });

  it('pins a field when it is edited', async () => {
    const { spec, onChange } = setup();
    await userEvent.type(screen.getByLabelText('Name'), 'X');
    const next = onChange.mock.calls.at(-1)![0] as CitySpec;
    expect(next.name).toBe(`${spec.name}X`);
    expect(next.pinned).toContain('name');
  });

  it('changes a select and pins it', async () => {
    const { onChange } = setup({ ...base(), affluence: 'modest' });
    await userEvent.selectOptions(screen.getByLabelText('Affluence'), 'opulent');
    expect(onChange.mock.calls.at(-1)![0]).toMatchObject({
      affluence: 'opulent',
      pinned: ['affluence'],
    });
  });

  it('lets a pinned field be unpinned, and disables its reroll while pinned', async () => {
    const spec = { ...base(), pinned: ['name'] };
    const { onChange, onReroll } = setup(spec);
    expect(screen.getByRole('button', { name: 'Reroll Name' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Reroll Climate' }));
    expect(onReroll).toHaveBeenCalledWith(['climate']);

    await userEvent.click(screen.getByLabelText('Pin Name'));
    expect(onChange.mock.calls.at(-1)![0].pinned).toEqual([]);
  });

  it('commits amenities one per line on blur, dropping blanks', async () => {
    const { onChange } = setup({ ...base(), amenities: ['a well'] });
    const box = screen.getByLabelText('Amenities');
    await userEvent.clear(box);
    await userEvent.type(box, 'a lighthouse{Enter}{Enter}a fish market');
    await userEvent.tab();
    expect(onChange.mock.calls.at(-1)![0]).toMatchObject({
      amenities: ['a lighthouse', 'a fish market'],
      pinned: ['amenities'],
    });
  });

  it('renames a district and pins the list', async () => {
    const { spec, onChange } = setup();
    await userEvent.type(screen.getByLabelText('District 1 name'), '!');
    const next = onChange.mock.calls.at(-1)![0] as CitySpec;
    expect(next.districts[0]!.name).toBe(`${spec.districts[0]!.name}!`);
    expect(next.pinned).toContain('districts');
  });
});
