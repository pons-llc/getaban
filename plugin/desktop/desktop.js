(() => {
  'use strict';

  const core = window.GETABAN_CORE;
  const PLUGIN_ID = kintone.$PLUGIN_ID;
  const config = core.normalizeConfig(kintone.plugin.app.getConfig(PLUGIN_ID));
  const grid = core.createGrid(config);
  const state = {
    scale: 0.72,
    bowAngle: 0,
    stampX: 0,
    stampY: 0,
    stampImages: [],
    stampFileKeys: [],
    selectedStampIndex: 0,
    backgroundImage: null,
    modal: null,
  };

  const api = (path, method, params) =>
    kintone.api(kintone.api.url(path, true), method, params);

  const escapeQueryValue = value =>
    String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  const createElement = (tagName, className, text) => {
    const el = document.createElement(tagName);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };

  const showMessage = (container, text, isError) => {
    container.textContent = text;
    container.className = isError ? 'getaban-message getaban-message-error' : 'getaban-message';
  };

  const fetchStampFileKeys = () => {
    const { code } = kintone.getLoginUser();
    const query = `pons_getaban_user_code = "${escapeQueryValue(code)}" order by $id asc`;
    return api('/k/v1/records.json', 'GET', {
      app: config.storageAppId,
      query,
      fields: ['pons_getaban_file_key'],
    }).then(({ records = [] }) =>
      records.map(r => r.pons_getaban_file_key?.value).filter(Boolean)
    );
  };

  const downloadFile = fileKey => {
    const url = `${kintone.api.url('/k/v1/file.json', true)}?fileKey=${encodeURIComponent(fileKey)}`;
    return fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }).then(res => {
      if (!res.ok) throw new Error('押印画像のダウンロードに失敗しました。');
      return res.blob();
    });
  };

  const loadImage = blob => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('押印画像を読み込めませんでした。'));
    image.src = URL.createObjectURL(blob);
  });

  const createFallbackImage = () => {
    const user = kintone.getLoginUser();
    const initials = String(user.name || user.code || '?').slice(0, 2);
    const escaped = initials.replace(/[<>&"]/g, c =>
      ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])
    );
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">` +
      `<circle cx="100" cy="100" r="90" fill="none" stroke="#dc2626" stroke-width="10"/>` +
      `<text x="100" y="100" font-size="80" text-anchor="middle" dominant-baseline="central"` +
      ` fill="#dc2626" font-family="sans-serif">${escaped}</text></svg>`;
    return loadImage(new Blob([svg], { type: 'image/svg+xml' }));
  };

  const drawBoard = (canvas) => {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const cellWidth = width / grid.columns;
    const cellHeight = height / grid.rows;

    ctx.clearRect(0, 0, width, height);

    if (state.backgroundImage) {
      ctx.drawImage(state.backgroundImage, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 1;
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let row = 0; row <= grid.rows; row++) {
        ctx.beginPath(); ctx.moveTo(0, row * cellHeight); ctx.lineTo(width, row * cellHeight); ctx.stroke();
      }
      for (let col = 0; col <= grid.columns; col++) {
        ctx.beginPath(); ctx.moveTo(col * cellWidth, 0); ctx.lineTo(col * cellWidth, height); ctx.stroke();
      }
      grid.cells.forEach(cell => {
        ctx.fillStyle = 'rgba(17, 24, 39, 0.58)';
        ctx.fillText(
          `${cell.rowTitle} / ${cell.columnTitle}`,
          cell.column * cellWidth + cellWidth / 2,
          cell.row * cellHeight + 18,
        );
      });
    }

    const currentStamp = state.stampImages[state.selectedStampIndex];
    if (!currentStamp) return;

    const size = Math.min(cellWidth, cellHeight) * core.clamp(state.scale, 0.25, 1.4);
    const rotation = core.clamp(state.bowAngle ?? 0, -45, 45) * Math.PI / 180;
    ctx.save();
    ctx.translate(state.stampX, state.stampY);
    ctx.rotate(rotation);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(currentStamp, -size / 2, -size / 2, size, size);
    ctx.restore();
  };

  const uploadCanvas = canvas =>
    new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      .then(blob => {
        const formData = new FormData();
        formData.append('__REQUEST_TOKEN__', kintone.getRequestToken());
        formData.append('file', blob, 'getaban.png');
        return fetch(kintone.api.url('/k/v1/file.json', true), {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          body: formData,
        });
      })
      .then(res => {
        if (!res.ok) throw new Error('押印済み画像のアップロードに失敗しました。');
        return res.json();
      })
      .then(({ fileKey }) => fileKey);

  const saveStampedImage = canvas =>
    uploadCanvas(canvas).then(fileKey =>
      api('/k/v1/record.json', 'PUT', {
        app: kintone.app.getId(),
        id: kintone.app.record.getId(),
        record: { pons_getaban: { value: [{ fileKey }] } },
      })
    );

  const openModal = () => {
    const overlay = createElement('div', 'getaban-overlay');
    const dialog = createElement('div', 'getaban-dialog');
    const header = createElement('div', 'getaban-dialog-header');
    const body = createElement('div', 'getaban-dialog-body');
    const board = createElement('canvas', 'getaban-board');
    const toolbar = createElement('div', 'getaban-toolbar');
    const scale = createElement('input', 'getaban-range');
    const bow = createElement('input', 'getaban-range');
    const message = createElement('div', 'getaban-message', '押印画像を読み込んでいます。');
    const footer = createElement('div', 'getaban-dialog-footer');
    const saveButton = createElement('button', 'getaban-primary', '押印する');
    const cancelButton = createElement('button', 'getaban-secondary', 'キャンセル');

    board.width = 960;
    board.height = 640;
    Object.assign(scale, { type: 'range', min: '25', max: '140', value: String(Math.round(state.scale * 100)) });
    Object.assign(bow, { type: 'range', min: '-45', max: '45', value: String(state.bowAngle) });

    const stampPickerContainer = createElement('div', 'getaban-stamp-picker-container');
    toolbar.append(
      stampPickerContainer,
      createElement('label', '', '大きさ'), scale,
      createElement('label', '', 'お辞儀'), bow,
      message,
    );
    header.append(createElement('h2', '', 'GETABAN'), createElement('button', 'getaban-icon-button', '×'));
    body.append(board, toolbar);
    footer.append(cancelButton, saveButton);
    dialog.append(header, body, footer);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    state.modal = overlay;

    state.stampImages = [];
    state.stampFileKeys = [];
    state.selectedStampIndex = 0;
    state.backgroundImage = null;
    state.stampX = board.width / 2;
    state.stampY = board.height / 2;
    drawBoard(board);

    const existingFiles = kintone.app.record.get().record.pons_getaban?.value;
    if (existingFiles?.length > 0) {
      downloadFile(existingFiles[0].fileKey)
        .then(loadImage)
        .then(image => { state.backgroundImage = image; drawBoard(board); })
        .catch(() => {});
    }

    const closeButton = header.querySelector('.getaban-icon-button');
    const close = () => { overlay.remove(); state.modal = null; };

    // D&D
    let isDragging = false;
    const getBoardPos = (e) => {
      const rect = board.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (board.width / rect.width),
        y: (e.clientY - rect.top) * (board.height / rect.height),
      };
    };
    board.addEventListener('mousedown', (e) => {
      isDragging = true;
      const { x, y } = getBoardPos(e);
      state.stampX = x;
      state.stampY = y;
      board.style.cursor = 'grabbing';
      drawBoard(board);
    });
    board.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const { x, y } = getBoardPos(e);
      state.stampX = x;
      state.stampY = y;
      drawBoard(board);
    });
    board.addEventListener('mouseup', () => { isDragging = false; board.style.cursor = ''; });
    board.addEventListener('mouseleave', () => { isDragging = false; board.style.cursor = ''; });

    scale.addEventListener('input', () => { state.scale = Number(scale.value) / 100; drawBoard(board); });
    bow.addEventListener('input', () => { state.bowAngle = Number(bow.value); drawBoard(board); });
    closeButton.addEventListener('click', close);
    cancelButton.addEventListener('click', close);
    saveButton.addEventListener('click', () => {
      saveButton.disabled = true;
      showMessage(message, '押印済み画像を保存しています。', false);
      kintone.showLoading('VISIBLE');
      const onBeforeUnload = e => { e.preventDefault(); e.returnValue = ''; };
      window.addEventListener('beforeunload', onBeforeUnload);
      saveStampedImage(board)
        .then(() => {
          window.removeEventListener('beforeunload', onBeforeUnload);
          kintone.showLoading('HIDDEN');
          showMessage(message, '保存しました。画面を再読み込みします。', false);
          location.reload();
        })
        .catch(error => {
          window.removeEventListener('beforeunload', onBeforeUnload);
          kintone.showLoading('HIDDEN');
          saveButton.disabled = false;
          showMessage(message, error.message || '保存に失敗しました。', true);
        });
    });

    const loadStampAt = async (index) => {
      if (state.stampImages[index]) return state.stampImages[index];
      const fileKey = state.stampFileKeys[index];
      const image = await (fileKey
        ? downloadFile(fileKey).then(loadImage).catch(createFallbackImage)
        : createFallbackImage()
      );
      state.stampImages[index] = image;
      return image;
    };

    const selectStamp = (index) => {
      state.selectedStampIndex = index;
      stampPickerContainer.querySelectorAll('.getaban-stamp-thumb').forEach((b, i) => {
        b.className = 'getaban-stamp-thumb' + (i === index ? ' is-selected' : '');
      });
      loadStampAt(index).then(() => drawBoard(board));
    };

    fetchStampFileKeys()
      .then(fileKeys => {
        state.stampFileKeys = fileKeys.length > 0 ? fileKeys : [null];
        if (state.stampFileKeys.length > 1) {
          state.stampFileKeys.forEach((_, index) => {
            const btn = document.createElement('button');
            btn.className = 'getaban-stamp-thumb' + (index === 0 ? ' is-selected' : '');
            btn.textContent = `ハンコ ${index + 1}`;
            btn.addEventListener('click', () => selectStamp(index));
            stampPickerContainer.appendChild(btn);
          });
        }
        showMessage(message, 'キャンバスをドラッグして位置を決めてください。', false);
        selectStamp(0);
      })
      .catch(() => {
        state.stampFileKeys = [null];
        showMessage(message, 'キャンバスをドラッグして位置を決めてください。', false);
        selectStamp(0);
      });
  };

  kintone.events.on(['app.record.create.show', 'app.record.edit.show'], event => {
    if (event.record.pons_getaban) {
      event.record.pons_getaban.disabled = true;
    }
    return event;
  });

  kintone.events.on('app.record.detail.show', event => {
    if (!config.storageAppId) return event;
    if (config.hideByStatus && config.hideStatuses.length > 0) {
      const statusField = Object.values(event.record).find(f => f.type === 'STATUS');
      if (config.hideStatuses.includes(statusField?.value ?? '')) return event;
    }
    const header = kintone.app.record.getHeaderMenuSpaceElement();
    if (!header || header.querySelector('.getaban-open-button')) return event;
    const button = createElement('button', 'getaban-open-button', '押印');
    button.addEventListener('click', openModal);
    header.appendChild(button);
    return event;
  });
})();
