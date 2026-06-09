const core = require('../src/common/getaban-core');

describe('GETABAN core', () => {
  test('normalizes grid titles and creates cells', () => {
    const grid = core.createGrid({
      rows: '2',
      columns: '3',
      rowTitles: '部長\n課長',
      columnTitles: '申請,承認',
    });

    expect(grid.cells).toHaveLength(6);
    expect(grid.cells[0]).toMatchObject({ rowTitle: '部長', columnTitle: '申請' });
    expect(grid.cells[2]).toMatchObject({ rowTitle: '部長', columnTitle: '列3' });
  });

  test('validates plugin config', () => {
    expect(core.validateConfig({ storageAppId: '10', targetFieldCode: 'getaban' }).ok).toBe(true);
    const invalid = core.validateConfig({ storageAppId: 'abc' });
    expect(invalid.ok).toBe(false);
    expect(invalid.errors).toHaveLength(1);
  });

  test('creates stamp placement inside selected cell', () => {
    const grid = core.createGrid({ rows: 2, columns: 2 });
    const placement = core.createStampPlacement(grid.cells[3], 800, 600, grid, 0.5, -15);
    expect(placement.x).toBe(600);
    expect(placement.y).toBe(450);
    expect(placement.size).toBe(150);
    expect(placement.rotation).toBeCloseTo(-0.261799, 5);
  });

  test('validates storage record single user and file', () => {
    const record = {
      pons_getaban_user: { value: [{ code: 'sato' }] },
      pons_getaban_image: { value: [{ fileKey: 'file-1' }] },
    };
    expect(core.validateStorageRecord(record).ok).toBe(true);

    record.pons_getaban_user.value.push({ code: 'tanaka' });
    expect(core.validateStorageRecord(record).errors[0]).toContain('1名');
  });

  test('builds managed field update for storage app', () => {
    const record = {
      pons_getaban_user: { value: [{ code: 'sato' }] },
      pons_getaban_image: { value: [{ fileKey: 'file-1' }] },
    };
    expect(core.buildStorageRecordUpdate(record)).toEqual({
      record: {
        pons_getaban_user_code: { value: 'sato' },
        pons_getaban_file_key: { value: 'file-1' },
      },
    });
  });
});
