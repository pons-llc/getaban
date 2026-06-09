(() => {
  'use strict';

  const FIELD_CODES = {
    user: 'pons_getaban_user',
    image: 'pons_getaban_image',
    fileKey: 'pons_getaban_file_key',
    userCode: 'pons_getaban_user_code',
  };

  const EVENTS = [
    'app.record.create.show',
    'app.record.edit.show',
    'app.record.detail.show',
  ];

  const getSingleValue = (record, fieldCode) => {
    const field = record?.[fieldCode];
    return Array.isArray(field?.value) ? field.value : [];
  };

  const validateStorageRecord = record => {
    const errors = [];
    if (getSingleValue(record, FIELD_CODES.user).length !== 1) {
      errors.push('ユーザー選択は1名だけ指定してください。');
    }
    return { ok: errors.length === 0, errors };
  };

  const extractStorageValues = record => {
    const [user] = getSingleValue(record, FIELD_CODES.user);
    const [file] = getSingleValue(record, FIELD_CODES.image);
    return { userCode: user?.code ?? '', fileKey: file?.fileKey ?? '' };
  };

  const buildStorageRecordUpdate = record => {
    const { userCode, fileKey } = extractStorageValues(record);
    return {
      record: {
        [FIELD_CODES.userCode]: { value: userCode },
        [FIELD_CODES.fileKey]: { value: fileKey },
      },
    };
  };

  const needsStorageBackfill = record => {
    const { userCode, fileKey } = extractStorageValues(record);
    const currentUserCode = record?.[FIELD_CODES.userCode]?.value ?? '';
    const currentFileKey = record?.[FIELD_CODES.fileKey]?.value ?? '';
    return Boolean(userCode && fileKey &&
      (userCode !== currentUserCode || fileKey !== currentFileKey));
  };

  const api = (path, method, params) =>
    kintone.api(kintone.api.url(path, true), method, params);

  const disableManagedFields = record => {
    if (record[FIELD_CODES.fileKey]) record[FIELD_CODES.fileKey].disabled = true;
    if (record[FIELD_CODES.userCode]) record[FIELD_CODES.userCode].disabled = true;
  };

  const validateEvent = event => {
    const result = validateStorageRecord(event.record);
    if (!result.ok) event.error = result.errors.join('\n');
    return event;
  };

  const updateManagedFields = event => {
    const { record } = buildStorageRecordUpdate(event.record);
    return api('/k/v1/record.json', 'PUT', {
      app: event.appId,
      id: event.recordId,
      record,
    }).then(() => event);
  };

  const backfillMissingRecords = appId =>
    api('/k/v1/records.json', 'GET', {
      app: appId,
      query: `${FIELD_CODES.fileKey} = "" or ${FIELD_CODES.userCode} = "" limit 500`,
    }).then(({ records }) => {
      const toUpdate = records
        .filter(r => needsStorageBackfill(r))
        .map(r => ({ id: r.$id.value, ...buildStorageRecordUpdate(r) }));
      if (toUpdate.length === 0) return 0;
      return api('/k/v1/records.json', 'PUT', { app: appId, records: toUpdate })
        .then(() => toUpdate.length);
    });

  if (typeof kintone !== 'undefined' && kintone.events) {
    kintone.events.on(EVENTS, event => { disableManagedFields(event.record); return event; });

    kintone.events.on(['app.record.create.submit', 'app.record.edit.submit'], validateEvent);

    kintone.events.on(
      ['app.record.create.submit.success', 'app.record.edit.submit.success'],
      updateManagedFields,
    );

    kintone.events.on('app.record.index.show', event => {
      const header = kintone.app.getHeaderMenuSpaceElement();
      if (!header || header.querySelector('.getaban-storage-backfill')) return event;
      const button = document.createElement('button');
      button.className = 'getaban-storage-backfill';
      button.textContent = '押印画像情報を補完';
      button.addEventListener('click', () => {
        button.disabled = true;
        button.textContent = '補完中...';
        backfillMissingRecords(event.appId)
          .then(count => {
            button.textContent = `${count}件を補完しました`;
            setTimeout(() => location.reload(), 900);
          })
          .catch(error => {
            button.disabled = false;
            button.textContent = error.message || '補完に失敗しました';
          });
      });
      header.appendChild(button);
      return event;
    });
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { disableManagedFields, validateEvent, updateManagedFields, backfillMissingRecords };
  }
})();
