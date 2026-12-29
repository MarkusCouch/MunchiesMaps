(function (global) {
  const DB_NAME = 'munchiesmaps-offline';
  const DB_VERSION = 2;
  const STORE_NAME = 'routes';
  const LEGACY_KEY = 'munchiesmaps.savedGpxRoute';
  const OFFLINE_RESET_MESSAGE = 'Offline storage was reset. Please save the route again.';

  let dbPromise = null;
  let hasNotifiedReset = false;

  function hasIndexedDb() {
    return typeof indexedDB !== 'undefined';
  }

  function isQuotaError(err) {
    return Boolean(err) && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22);
  }

  // Only when saved routes became unreachable: the database was deleted and recreated, or reading it
  // failed. A failed write or delete reports its own result instead.
  function notifyOfflineReset() {
    if (hasNotifiedReset) return;
    hasNotifiedReset = true;
    console.warn(`[offline-store] ${OFFLINE_RESET_MESSAGE}`);
    if (typeof global.showMapToast === 'function') {
      global.showMapToast(OFFLINE_RESET_MESSAGE);
    }
  }

  function deleteOfflineDb() {
    if (!hasIndexedDb()) return Promise.resolve(false);
    return new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      req.onblocked = () => {
        console.warn('[offline-store] DB deletion blocked');
        resolve(false);
      };
    });
  }

  async function repairOfflineDb() {
    console.warn('[offline-store] Missing routes store. Resetting offline DB.');
    const deleted = await deleteOfflineDb();
    if (!deleted) {
      notifyOfflineReset();
    }
    return deleted;
  }

  async function ensureRoutesStore(db) {
    if (!db) return false;
    if (db.objectStoreNames.contains(STORE_NAME)) return true;
    db.close();
    dbPromise = null;
    await repairOfflineDb();
    notifyOfflineReset();
    return false;
  }

  function openDb() {
    if (!hasIndexedDb()) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        if (db.objectStoreNames.contains(STORE_NAME)) {
          resolve(db);
          return;
        }
        db.close();
        dbPromise = null;
        repairOfflineDb()
          .then(() => openDb())
          .then(resolve)
          .catch(reject);
      };
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    }).catch((err) => {
      console.warn('[offline-store] IndexedDB unavailable, using localStorage fallback.', err);
      return null;
    });
    return dbPromise;
  }

  function readFallbackMap() {
    try {
      const raw = localStorage.getItem('munchiesmaps.offlineRoutes');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeFallbackMap(map) {
    try {
      localStorage.setItem('munchiesmaps.offlineRoutes', JSON.stringify(map || {}));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Stores a package. `replace: true` (one saved route at a time): in the localStorage fallback the
   * stored routes become just this one in a single write, so no room for two copies is needed and the
   * old ones stay if the write fails. With IndexedDB the caller deletes the others after the write.
   * Resolves false if the fallback could not store it; rejects with a QuotaExceededError if
   * IndexedDB is full (nothing was reset, and nothing was written).
   */
  async function saveOfflineRoute(pkg, options) {
    if (!pkg || !pkg.id) throw new Error('Offline route package requires id');
    const replace = Boolean(options && options.replace);
    const writeToFallback = () => {
      const map = replace ? {} : readFallbackMap();
      map[pkg.id] = pkg;
      return writeFallbackMap(map);
    };
    const db = await openDb();
    if (!db || !(await ensureRoutesStore(db))) {
      return writeToFallback();
    }
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(pkg);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(req.error || tx.error || new Error('saveOfflineRoute failed'));
        tx.onabort = () => reject(tx.error || req.error || new Error('saveOfflineRoute transaction aborted'));
      });
    } catch (err) {
      if (isQuotaError(err)) {
        console.warn('[offline-store] saveOfflineRoute: storage full.', err);
        throw err;
      }
      // The route goes to the fallback instead; nothing was reset, so no notice here.
      console.warn('[offline-store] saveOfflineRoute failed, using fallback.', err);
      return writeToFallback();
    }
  }

  async function loadOfflineRoute(id) {
    try {
      if (!id) return null;
      const db = await openDb();
      if (!db || !(await ensureRoutesStore(db))) {
        const map = readFallbackMap();
        return map[id] || null;
      }
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error || new Error('loadOfflineRoute failed'));
        tx.onabort = () => reject(tx.error || new Error('loadOfflineRoute transaction aborted'));
      });
    } catch (err) {
      console.warn('[offline-store] loadOfflineRoute failed, using fallback.', err);
      notifyOfflineReset();
      const map = readFallbackMap();
      return map[id] || null;
    }
  }

  async function deleteOfflineRoute(id) {
    if (!id) return false;
    const db = await openDb();
    if (!db || !(await ensureRoutesStore(db))) {
      const map = readFallbackMap();
      if (!(id in map)) return false;
      delete map[id];
      return writeFallbackMap(map);
    }
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('deleteOfflineRoute failed'));
        tx.onabort = () => reject(tx.error || new Error('deleteOfflineRoute transaction aborted'));
      });
    } catch (err) {
      // A failed delete resets nothing: no notice.
      console.warn('[offline-store] deleteOfflineRoute failed, using fallback.', err);
      const map = readFallbackMap();
      if (!(id in map)) return false;
      delete map[id];
      return writeFallbackMap(map);
    }
  }

  async function listOfflineRoutes() {
    try {
      const db = await openDb();
      if (!db || !(await ensureRoutesStore(db))) {
        const map = readFallbackMap();
        return Object.values(map || {}).sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
      }
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
          resolve(rows);
        };
        req.onerror = () => reject(req.error || new Error('listOfflineRoutes failed'));
        tx.onabort = () => reject(tx.error || new Error('listOfflineRoutes transaction aborted'));
      });
    } catch (err) {
      console.warn('[offline-store] listOfflineRoutes failed, using fallback list.', err);
      notifyOfflineReset();
      const map = readFallbackMap();
      return Object.values(map || {}).sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
    }
  }

  async function migrateLegacySavedRoute(buildPackageFromRawGpx) {
    let rawLegacy;
    try {
      rawLegacy = localStorage.getItem(LEGACY_KEY);
    } catch {
      return null;
    }
    if (!rawLegacy) return null;
    let parsed;
    try {
      parsed = JSON.parse(rawLegacy);
    } catch {
      localStorage.removeItem(LEGACY_KEY);
      return null;
    }
    const rawText = typeof parsed?.rawText === 'string' ? parsed.rawText.trim() : '';
    if (!rawText || typeof buildPackageFromRawGpx !== 'function') return null;
    try {
      const pkg = await buildPackageFromRawGpx(rawText);
      // The legacy route stays until it is stored (a GPX without points has nothing to migrate).
      if (pkg?.id && (await saveOfflineRoute(pkg)) === false) return null;
      localStorage.removeItem(LEGACY_KEY);
      return pkg || null;
    } catch (err) {
      console.warn('[offline-store] Legacy migration failed', err);
      return null;
    }
  }

  global.offlineRouteStore = {
    saveOfflineRoute,
    loadOfflineRoute,
    deleteOfflineRoute,
    listOfflineRoutes,
    migrateLegacySavedRoute
  };
})(window);
