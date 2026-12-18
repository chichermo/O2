/**
 * O2 bijlagen: upload via server signed URL + metadata API.
 * Zonder API-sessie: base64 in localStorage/incident-JSON.
 */
(function () {
  const LOCAL_KEY = 'o2_bijlagen_pending';
  const MAX_BYTES = 10 * 1024 * 1024;

  function apiFetch(url, init) {
    if (window.O2Auth && typeof window.O2Auth.apiFetch === 'function') {
      return window.O2Auth.apiFetch(url, init);
    }
    return fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' });
  }

  function uid() {
    return crypto.randomUUID();
  }

  function formatSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function getZoneRoot(el) {
    return el.closest('[data-file-zone]') || el;
  }

  function getListEl(zone) {
    return zone.querySelector('.file-zone-list');
  }

  function renderZone(zone) {
    const list = getListEl(zone);
    if (!list) return;
    const files = zone.__o2Files || [];
    if (!files.length) {
      list.innerHTML = '<p class="file-zone-empty">Nog geen bestanden toegevoegd.</p>';
      return;
    }
    list.innerHTML = files
      .map(
        (f) => `
      <div class="file-item" data-file-id="${escapeHtml(f.id)}">
        <div class="file-item-info">
          <span class="file-item-name">${escapeHtml(f.name)}</span>
          <span class="file-item-size">${formatSize(f.size)}</span>
        </div>
        <div class="file-item-actions no-print">
          ${
            f.url || f.dataUrl
              ? `<a href="${escapeHtml(f.url || f.dataUrl)}" class="btn-ghost btn-small" target="_blank" rel="noopener noreferrer" download="${escapeHtml(f.name)}">Openen</a>`
              : ''
          }
          <button type="button" class="btn-ghost btn-small file-remove" data-file-id="${escapeHtml(f.id)}">Verwijderen</button>
        </div>
      </div>`
      )
      .join('');
  }

  function addFilesToZone(zone, fileList) {
    if (!zone.__o2Files) zone.__o2Files = [];
    const added = [];
    [...fileList].forEach((file) => {
      if (file.size > MAX_BYTES) {
        alert(`"${file.name}" is te groot (max. ${formatSize(MAX_BYTES)}).`);
        return;
      }
      const entry = {
        id: uid(),
        name: file.name,
        size: file.size,
        mimeType: file.type || '',
        file,
      };
      zone.__o2Files.push(entry);
      added.push(entry);
    });
    renderZone(zone);
    zone.dispatchEvent(new CustomEvent('o2fileschange'));
    return added;
  }

  function removeFromZone(zone, fileId) {
    zone.__o2Files = (zone.__o2Files || []).filter((f) => f.id !== fileId);
    renderZone(zone);
    zone.dispatchEvent(new CustomEvent('o2fileschange'));
  }

  function mountZone(container) {
    if (!container) return null;
    container.classList.add('file-zone');
    if (!container.querySelector('.file-zone-list')) {
      container.insertAdjacentHTML(
        'beforeend',
        `
      <div class="file-zone-list"></div>
      <div class="btn-row no-print">
        <label class="btn-secondary btn-small file-add-btn">
          Bestand toevoegen
          <input type="file" class="file-input" multiple>
        </label>
      </div>
      <p class="hint file-zone-hint no-print">Je kunt bestanden toevoegen (afbeelding, PDF of Word). Maximum ${formatSize(MAX_BYTES)} per bestand.</p>
    `
      );
    }
    if (!container.__o2Files) container.__o2Files = [];

    if (!container.dataset.fileMounted) {
      container.dataset.fileMounted = '1';
      container.querySelector('.file-input').addEventListener('change', (e) => {
        if (e.target.files?.length) addFilesToZone(container, e.target.files);
        e.target.value = '';
      });
      container.addEventListener('click', (e) => {
        const btn = e.target.closest('.file-remove');
        if (!btn) return;
        removeFromZone(container, btn.dataset.fileId);
      });
    }

    renderZone(container);
    return container;
  }

  function getZoneFiles(zoneOrContainer) {
    const zone = getZoneRoot(zoneOrContainer);
    return (zone.__o2Files || []).map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      mimeType: f.mimeType || '',
      url: f.url || '',
      dataUrl: f.dataUrl || '',
      storagePath: f.storagePath || '',
    }));
  }

  function setZoneFiles(zoneOrContainer, files) {
    const zone = getZoneRoot(zoneOrContainer);
    zone.__o2Files = (files || []).map((f) => ({ ...f, file: null }));
    renderZone(zone);
  }

  function clearZone(zoneOrContainer) {
    const zone = getZoneRoot(zoneOrContainer);
    zone.__o2Files = [];
    renderZone(zone);
  }

  function formatFilesForReport(files) {
    if (!files || !files.length) return '';
    return files
      .map((f, i) => {
        const link = f.url || f.dataUrl;
        return link
          ? `   ${i + 1}. ${f.name} (${formatSize(f.size)}) — ${link}`
          : `   ${i + 1}. ${f.name} (${formatSize(f.size)})`;
      })
      .join('\n');
  }

  async function uploadOne(incidentId, section, fileMeta, opvolgingNr) {
    if (fileMeta.url || fileMeta.dataUrl) {
      return {
        id: fileMeta.id,
        name: fileMeta.name,
        size: fileMeta.size,
        mimeType: fileMeta.mimeType || '',
        url: fileMeta.url || fileMeta.dataUrl,
        storagePath: fileMeta.storagePath || '',
      };
    }

    if (!fileMeta.file && !fileMeta.dataUrl) return null;

    const signRes = await apiFetch('/api/attachments/sign', {
      method: 'POST',
      body: JSON.stringify({
        incidentId,
        section,
        fileId: fileMeta.id,
        name: fileMeta.name,
        mimeType: fileMeta.mimeType || '',
        size: fileMeta.size,
        opvolgingNr: opvolgingNr ?? null,
      }),
    });
    if (signRes.status === 401 || signRes.status === 503) {
      const dataUrl = fileMeta.dataUrl || (await readFileAsDataUrl(fileMeta.file));
      return {
        id: fileMeta.id,
        name: fileMeta.name,
        size: fileMeta.size,
        mimeType: fileMeta.mimeType || '',
        dataUrl,
        url: '',
        storagePath: '',
      };
    }
    const signData = await signRes.json().catch(() => ({}));
    if (!signRes.ok || !signData.signedUrl) {
      throw new Error(signData.error || 'Upload-URL mislukt');
    }

    const body = fileMeta.file;
    const putHeaders = {};
    if (fileMeta.mimeType) putHeaders['Content-Type'] = fileMeta.mimeType;
    const putRes = await fetch(signData.signedUrl, {
      method: 'PUT',
      headers: putHeaders,
      body,
    });
    if (!putRes.ok) {
      const text = await putRes.text().catch(() => '');
      throw new Error(text || 'Upload naar storage mislukt');
    }

    const completeRes = await apiFetch('/api/attachments/complete', {
      method: 'POST',
      body: JSON.stringify({
        id: fileMeta.id,
        incidentId,
        section,
        opvolgingNr: opvolgingNr ?? null,
        name: fileMeta.name,
        storagePath: signData.storagePath,
        size: fileMeta.size,
        mimeType: fileMeta.mimeType || '',
      }),
    });
    const completeData = await completeRes.json().catch(() => ({}));
    if (completeData.file) return completeData.file;

    return {
      id: fileMeta.id,
      name: fileMeta.name,
      size: fileMeta.size,
      mimeType: fileMeta.mimeType || '',
      url: signData.fileUrl || '',
      storagePath: signData.storagePath || '',
    };
  }

  async function prepareIncidentAttachments(incident) {
    const beschrijvingRaw = incident.beschrijvingBijlagen || [];
    const beschrijvingBijlagen = [];

    for (const f of beschrijvingRaw) {
      const uploaded = await uploadOne(incident.id, 'beschrijving', f, null);
      if (uploaded) beschrijvingBijlagen.push(uploaded);
    }

    const opvolgingen = [];
    for (const opv of incident.opvolgingen || []) {
      const bijlagen = [];
      for (const f of opv.bijlagen || []) {
        const uploaded = await uploadOne(incident.id, 'opvolging', f, opv.nr);
        if (uploaded) bijlagen.push(uploaded);
      }
      opvolgingen.push({ ...opv, bijlagen });
    }

    return {
      ...incident,
      beschrijvingBijlagen,
      opvolgingen,
    };
  }

  function clearLocalPending() {
    try {
      localStorage.removeItem(LOCAL_KEY);
    } catch {
      /* ignore */
    }
  }

  window.O2Files = {
    mountZone,
    getZoneFiles,
    setZoneFiles,
    clearZone,
    formatFilesForReport,
    formatSize,
    prepareIncidentAttachments,
    isRemote() {
      return !!(window.O2DB && window.O2DB.isRemote && window.O2DB.isRemote());
    },
    clearLocalPending,
  };
})();
