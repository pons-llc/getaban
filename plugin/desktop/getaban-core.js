'use strict';

const DEFAULT_FIELD_CODES = {
  user: 'pons_getaban_user',
  image: 'pons_getaban_image',
  fileKey: 'pons_getaban_file_key',
  userCode: 'pons_getaban_user_code',
};

function toInteger(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(Math.max(Number(value), min), max);
}

function splitTitles(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String).map(s => s.trim()).filter(Boolean);
  return String(value).split(/\r?\n|,/).map(s => s.trim()).filter(Boolean);
}

function normalizeTitles(value, count, prefix) {
  const titles = splitTitles(value);
  return Array.from({ length: count }, (_, i) => titles[i] || prefix + String(i + 1));
}

function normalizeConfig(rawConfig) {
  const config = rawConfig || {};
  const rows = clamp(toInteger(config.rows, 3), 1, 12);
  const columns = clamp(toInteger(config.columns, 3), 1, 12);
  return {
    storageAppId: String(config.storageAppId || '').trim(),
    rows,
    columns,
    rowTitles: normalizeTitles(config.rowTitles, rows, '行'),
    columnTitles: normalizeTitles(config.columnTitles, columns, '列'),
    hideByStatus: config.hideByStatus === 'true',
    hideStatuses: String(config.hideStatuses || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
  };
}

function validateConfig(rawConfig) {
  const config = normalizeConfig(rawConfig);
  const errors = [];
  if (!/^[1-9][0-9]*$/.test(config.storageAppId)) {
    errors.push('押印画像保管アプリIDを正の整数で指定してください。');
  }
  return { ok: errors.length === 0, errors, config };
}

function createGrid(rawConfig) {
  const config = normalizeConfig(rawConfig);
  const cells = [];
  for (let row = 0; row < config.rows; row++) {
    for (let col = 0; col < config.columns; col++) {
      cells.push({
        id: `${row}-${col}`,
        row,
        column: col,
        rowTitle: config.rowTitles[row],
        columnTitle: config.columnTitles[col],
      });
    }
  }
  return {
    rows: config.rows,
    columns: config.columns,
    rowTitles: config.rowTitles,
    columnTitles: config.columnTitles,
    cells,
  };
}

function createStampPlacement(cell, canvasWidth, canvasHeight, grid, scale, bowAngle) {
  const cellWidth = canvasWidth / grid.columns;
  const cellHeight = canvasHeight / grid.rows;
  const size = Math.min(cellWidth, cellHeight) * clamp(scale ?? 0.72, 0.25, 1.4);
  return {
    x: cell.column * cellWidth + cellWidth / 2,
    y: cell.row * cellHeight + cellHeight / 2,
    size,
    rotation: clamp(bowAngle ?? 0, -45, 45) * Math.PI / 180,
  };
}

function getSingleValue(record, fieldCode) {
  const field = record?.[fieldCode];
  return Array.isArray(field?.value) ? field.value : [];
}

function validateStorageRecord(record, fieldCodes) {
  const codes = { ...DEFAULT_FIELD_CODES, ...fieldCodes };
  const errors = [];
  if (getSingleValue(record, codes.user).length !== 1) {
    errors.push('ユーザー選択は1名だけ指定してください。');
  }
  if (getSingleValue(record, codes.image).length !== 1) {
    errors.push('画像添付は1ファイルだけ指定してください。');
  }
  return { ok: errors.length === 0, errors };
}

function extractStorageValues(record, fieldCodes) {
  const codes = { ...DEFAULT_FIELD_CODES, ...fieldCodes };
  const [user] = getSingleValue(record, codes.user);
  const [file] = getSingleValue(record, codes.image);
  return {
    userCode: user?.code ?? '',
    fileKey: file?.fileKey ?? '',
  };
}

function buildStorageRecordUpdate(record, fieldCodes) {
  const codes = { ...DEFAULT_FIELD_CODES, ...fieldCodes };
  const { userCode, fileKey } = extractStorageValues(record, codes);
  return {
    record: {
      [codes.userCode]: { value: userCode },
      [codes.fileKey]: { value: fileKey },
    },
  };
}

function needsStorageBackfill(record, fieldCodes) {
  const codes = { ...DEFAULT_FIELD_CODES, ...fieldCodes };
  const { userCode, fileKey } = extractStorageValues(record, codes);
  const currentUserCode = record?.[codes.userCode]?.value ?? '';
  const currentFileKey = record?.[codes.fileKey]?.value ?? '';
  return Boolean(userCode && fileKey &&
    (userCode !== currentUserCode || fileKey !== currentFileKey));
}

const GETABAN_CORE = {
  DEFAULT_FIELD_CODES,
  clamp,
  normalizeTitles,
  normalizeConfig,
  validateConfig,
  createGrid,
  createStampPlacement,
  validateStorageRecord,
  extractStorageValues,
  buildStorageRecordUpdate,
  needsStorageBackfill,
};

if (typeof module === 'object' && module.exports) {
  module.exports = GETABAN_CORE;
} else {
  window.GETABAN_CORE = GETABAN_CORE;
}
