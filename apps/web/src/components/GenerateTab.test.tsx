import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeDistrict, makeHex, makeMap } from '../test/fixtures';
import { GenerateTab } from './GenerateTab';

const client = {
  rollSpec: vi.fn(),
  rerollSpec: vi.fn(),
  createCityJob: vi.fn(),
  submitResult: vi.fn(),
  createDistrictJob: vi.fn(),
  getJob: vi.fn(),
};

function setup(over: Partial<Parameters<typeof GenerateTab>[0]> = {}) {
  const handlers = {
    onSelectHex: vi.fn(),
    onOpenMap: vi.fn(),
    onOpenQueue: vi.fn(),
    onQueued: vi.fn(),
    onImported: vi.fn(),
    onCreateBlank: vi.fn(),
  };
  render(
    <GenerateTab
      map={makeMap({ kind: 'region' })}
      hex={makeHex({ id: 4 })}
      districts={null}
      district={null}
      cityFootprint={null}
      client={client as never}
      {...handlers}
      {...over}
    />,
  );
  return handlers;
}

describe('GenerateTab', () => {
  it('offers the city form on a free region hex', () => {
    const hex = makeHex({ id: 4 });
    setup({ hex, cityFootprint: [hex] });
    expect(screen.getByRole('button', { name: 'Quick town' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Queue every district/)).toBeInTheDocument();
  });

  it('offers the district form for an ungenerated district, above the district list', () => {
    const d = makeDistrict({ index: 1, name: 'High Row' });
    setup({
      map: makeMap({ kind: 'city' }),
      hex: makeHex({ id: 100 }),
      districts: { overviewJobId: 9, districts: [makeDistrict(), d] },
      district: d,
    });
    expect(screen.getByRole('region', { name: 'Generate High Row' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Districts' })).toBeInTheDocument();
  });

  it('shows no form for a district that is already generated', () => {
    const d = makeDistrict({ status: 'generated', mapId: 3 });
    setup({
      map: makeMap({ kind: 'city' }),
      districts: { overviewJobId: 9, districts: [d] },
      district: d,
    });
    expect(screen.queryByRole('region', { name: /Generate/ })).not.toBeInTheDocument();
  });

  it('offers a blank district on a free hex of a city map', async () => {
    const { onCreateBlank } = setup({ map: makeMap({ kind: 'city' }), hex: makeHex({ id: 8 }) });
    await userEvent.click(screen.getByRole('button', { name: /create/i }));
    expect(onCreateBlank).toHaveBeenCalledWith(8, expect.any(Object));
  });

  it('says there is nothing to generate when nothing applies', () => {
    setup({ map: makeMap({ kind: 'district' }), hex: null });
    expect(screen.getByText(/nothing to generate/i)).toBeInTheDocument();
  });
});
