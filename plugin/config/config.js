(() => {
  'use strict';

  const core = window.GETABAN_CORE;
  const PLUGIN_ID = kintone.$PLUGIN_ID;
  const form = document.querySelector('.js-getaban-config');
  const message = document.querySelector('.js-getaban-message');
  const statusSection = document.querySelector('.js-getaban-status-section');
  const statusList = document.querySelector('.js-getaban-status-list');
  const inputs = {
    storageAppId: document.querySelector('[name="storageAppId"]'),
    rows: document.querySelector('[name="rows"]'),
    columns: document.querySelector('[name="columns"]'),
    rowTitles: document.querySelector('[name="rowTitles"]'),
    columnTitles: document.querySelector('[name="columnTitles"]'),
    hideByStatus: document.querySelector('[name="hideByStatus"]'),
  };

  const api = (path, method, params) =>
    kintone.api(kintone.api.url(path, true), method, params);

  const setMessage = (text, isError) => {
    message.textContent = text;
    message.className = isError
      ? 'getaban-config-message is-error js-getaban-message'
      : 'getaban-config-message js-getaban-message';
  };

  const getCurrentAppId = () => {
    if (kintone.app && typeof kintone.app.getId === 'function') {
      return kintone.app.getId();
    }
    const match = location.pathname.match(/\/k\/(?:guest\/\d+\/)?(\d+)\//);
    return match ? match[1] : '';
  };

  const loadStatuses = (selectedStatuses = []) => {
    const appId = getCurrentAppId();
    if (!appId) return;
    api('/k/v1/app/status.json', 'GET', { app: appId })
      .then(response => {
        if (!response.enable) {
          statusList.textContent = 'このアプリはプロセス管理が有効ではありません。';
          return;
        }
        statusList.innerHTML = '';
        Object.keys(response.states).forEach(name => {
          const label = document.createElement('label');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.value = name;
          cb.checked = selectedStatuses.includes(name);
          label.append(cb, ` ${name}`);
          statusList.appendChild(label);
        });
      })
      .catch(() => {
        statusList.textContent = 'ステータスの取得に失敗しました。';
      });
  };

  const getSelectedStatuses = () =>
    Array.from(statusList.querySelectorAll('input[type="checkbox"]:checked'))
      .map(cb => cb.value);

  const loadConfig = () => {
    const config = core.normalizeConfig(kintone.plugin.app.getConfig(PLUGIN_ID));
    inputs.storageAppId.value = config.storageAppId;
    inputs.rows.value = config.rows;
    inputs.columns.value = config.columns;
    inputs.rowTitles.value = config.rowTitles.join('\n');
    inputs.columnTitles.value = config.columnTitles.join('\n');
    inputs.hideByStatus.checked = config.hideByStatus;
    statusSection.style.display = config.hideByStatus ? '' : 'none';
    loadStatuses(config.hideStatuses);
  };

  const readConfig = () => ({
    storageAppId: inputs.storageAppId.value,
    rows: inputs.rows.value,
    columns: inputs.columns.value,
    rowTitles: inputs.rowTitles.value,
    columnTitles: inputs.columnTitles.value,
    hideByStatus: inputs.hideByStatus.checked ? 'true' : 'false',
    hideStatuses: getSelectedStatuses().join('\n'),
  });

  const ensureTargetFileField = (fieldCode) => {
    const appId = getCurrentAppId();
    if (!appId) return Promise.resolve();
    return api('/k/v1/app/form/fields.json', 'GET', { app: appId }).then(response => {
      if (response.properties?.[fieldCode]) return null;
      return api('/k/v1/preview/app/form/fields.json', 'POST', {
        app: appId,
        properties: {
          [fieldCode]: { type: 'FILE', code: fieldCode, label: 'GETABAN押印画像' },
        },
      });
    });
  };

  inputs.hideByStatus.addEventListener('change', () => {
    statusSection.style.display = inputs.hideByStatus.checked ? '' : 'none';
  });

  loadConfig();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = core.validateConfig(readConfig());
    if (!result.ok) {
      setMessage(result.errors.join('\n'), true);
      return;
    }
    setMessage('設定を保存しています。', false);
    ensureTargetFileField('pons_getaban').then(() => {
      kintone.plugin.app.setConfig({
        storageAppId: result.config.storageAppId,
        rows: String(result.config.rows),
        columns: String(result.config.columns),
        rowTitles: result.config.rowTitles.join('\n'),
        columnTitles: result.config.columnTitles.join('\n'),
        hideByStatus: result.config.hideByStatus ? 'true' : 'false',
        hideStatuses: result.config.hideStatuses.join('\n'),
      });
    }).catch(error => {
      setMessage(error.message || '保存先フィールドの作成に失敗しました。アプリ管理権限を確認してください。', true);
    });
  });
})();
