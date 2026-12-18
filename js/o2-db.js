/**
 * Persistencia O2: server API (/api/incidents, /api/lijsten) met fallback naar localStorage.
 * Geen directe Supabase anon-client meer in de browser.
 */
(function () {
  const LOCAL_KEY = 'o2_incidenten';
  let cache = null;
  let remoteReady = false;

  function apiFetch(url, init) {
    if (window.O2Auth && typeof window.O2Auth.apiFetch === 'function') {
      return window.O2Auth.apiFetch(url, init);
    }
    return fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' });
  }

  function readLocal() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
    } catch {
      return [];
    }
  }

  async function loadAll() {
    try {
      const res = await apiFetch('/api/incidents');
      if (res.status === 401 || res.status === 503) {
        remoteReady = false;
        if (res.status === 503) {
          console.warn('O2 API niet geconfigureerd (env vars); lokale modus.');
        }
        return readLocal();
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error('O2 API load:', data.error || res.status);
        remoteReady = false;
        return readLocal();
      }
      remoteReady = true;
      return Array.isArray(data.incidents) ? data.incidents : [];
    } catch (err) {
      console.error('O2 API load:', err);
      remoteReady = false;
      return readLocal();
    }
  }

  window.O2DB = {
    async init() {
      cache = await loadAll();
      return {
        count: cache.length,
        mode: remoteReady ? 'supabase' : 'local',
      };
    },
    getAll() {
      return cache || [];
    },
    isRemote() {
      return remoteReady;
    },
    async reload() {
      cache = await loadAll();
      return cache;
    },
    async save(incident) {
      if (!cache) cache = [];
      const index = cache.findIndex((item) => item.id === incident.id);
      const updated = index >= 0;
      if (updated) cache[index] = incident;
      else cache.push(incident);

      try {
        const res = await apiFetch('/api/incidents', {
          method: 'POST',
          body: JSON.stringify({ incident, updated }),
        });
        if (res.status === 401 || res.status === 503) {
          remoteReady = false;
          localStorage.setItem(LOCAL_KEY, JSON.stringify(cache));
          return { mode: 'local', updated };
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          console.error('O2 API save:', data.error || res.status);
          localStorage.setItem(LOCAL_KEY, JSON.stringify(cache));
          throw new Error(data.error || 'Opslaan mislukt');
        }
        remoteReady = true;
        if (data.incident) {
          if (updated) cache[index] = data.incident;
          else cache[cache.length - 1] = data.incident;
        }
        return { mode: 'supabase', updated };
      } catch (err) {
        if (err && err.message && !/Opslaan|API/.test(String(err.message))) {
          // network
          localStorage.setItem(LOCAL_KEY, JSON.stringify(cache));
          remoteReady = false;
          return { mode: 'local', updated };
        }
        throw err;
      }
    },
    async remove(id) {
      if (!cache) cache = [];
      cache = cache.filter((item) => item.id !== id);

      const res = await apiFetch('/api/incidents/' + encodeURIComponent(id), {
        method: 'DELETE',
      });
      if (res.status === 401 || res.status === 503) {
        remoteReady = false;
        localStorage.setItem(LOCAL_KEY, JSON.stringify(cache));
        return { mode: 'local' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error('O2 API delete:', data.error || res.status);
        throw new Error(data.error || 'Verwijderen mislukt');
      }
      remoteReady = true;
      return { mode: 'supabase' };
    },
    async clear() {
      cache = [];
      localStorage.removeItem(LOCAL_KEY);

      const res = await apiFetch('/api/incidents', { method: 'DELETE' });
      if (res.status === 401 || res.status === 503) {
        remoteReady = false;
        return { mode: 'local' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Wissen mislukt');
      }
      remoteReady = true;
      return { mode: 'supabase' };
    },
    /** Gedeelde naamlijsten (leerlingen / personeel / team) via API → app_settings. */
    async loadLijsten() {
      try {
        const res = await apiFetch('/api/lijsten');
        if (!res.ok) {
          if (res.status !== 401 && res.status !== 503) {
            const data = await res.json().catch(() => ({}));
            console.error('O2 lijsten load:', data.error || res.status);
          }
          return null;
        }
        const data = await res.json();
        return data.lijsten || null;
      } catch (err) {
        console.error('O2 lijsten load:', err);
        return null;
      }
    },
    async saveLijsten(lijsten) {
      const payload = {
        leerlingen: Array.isArray(lijsten?.leerlingen) ? lijsten.leerlingen : [],
        personeel: Array.isArray(lijsten?.personeel) ? lijsten.personeel : [],
        team: Array.isArray(lijsten?.team) ? lijsten.team : [],
      };
      const res = await apiFetch('/api/lijsten', {
        method: 'PUT',
        body: JSON.stringify({ lijsten: payload }),
      });
      if (res.status === 401 || res.status === 503) {
        return { mode: 'local', lijsten: payload };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error('O2 lijsten save:', data.error || res.status);
        throw new Error(data.error || 'Lijsten opslaan mislukt');
      }
      return { mode: 'supabase', lijsten: data.lijsten || payload };
    },
  };
})();
