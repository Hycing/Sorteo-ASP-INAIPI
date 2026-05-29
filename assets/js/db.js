// IndexedDB wrapper para la app de rifa
const DB_NAME = 'RifaDiaMadresDB';
const DB_VERSION = 1;

const REGIONES = ['Sur', 'Norte Oriental', 'Norte Occidental', 'Este', 'Metropolitana', 'Sede'];

const db = {
  _dbPromise: null,

  open() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const idb = e.target.result;
        if (!idb.objectStoreNames.contains('participantes')) {
          const store = idb.createObjectStore('participantes', { keyPath: 'cedula' });
          store.createIndex('region', 'region', { unique: false });
        }
        if (!idb.objectStoreNames.contains('premios')) {
          idb.createObjectStore('premios', { keyPath: 'id', autoIncrement: true });
        }
        if (!idb.objectStoreNames.contains('ganadores')) {
          const g = idb.createObjectStore('ganadores', { keyPath: 'id', autoIncrement: true });
          g.createIndex('region', 'region', { unique: false });
          g.createIndex('cedula', 'cedula', { unique: false });
        }
        if (!idb.objectStoreNames.contains('config')) {
          idb.createObjectStore('config', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._dbPromise;
  },

  async _tx(store, mode = 'readonly') {
    const idb = await this.open();
    return idb.transaction(store, mode).objectStore(store);
  },

  async addParticipantes(lista, modo = 'reemplazar') {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('participantes', 'readwrite');
      const store = tx.objectStore('participantes');
      if (modo === 'reemplazar') store.clear();
      let agregados = 0;
      for (const p of lista) {
        store.put(p);
        agregados++;
      }
      tx.oncomplete = () => resolve(agregados);
      tx.onerror = () => reject(tx.error);
    });
  },

  async getParticipantes(region = null) {
    const store = await this._tx('participantes');
    return new Promise((resolve, reject) => {
      const result = [];
      const source = region ? store.index('region').openCursor(IDBKeyRange.only(region)) : store.openCursor();
      source.onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { result.push(cur.value); cur.continue(); }
        else resolve(result);
      };
      source.onerror = () => reject(source.error);
    });
  },

  async countParticipantesPorRegion() {
    const todos = await this.getParticipantes();
    const conteo = {};
    REGIONES.forEach(r => conteo[r] = 0);
    todos.forEach(p => { conteo[p.region] = (conteo[p.region] || 0) + 1; });
    return conteo;
  },

  async clearParticipantes() {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('participantes', 'readwrite');
      tx.objectStore('participantes').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async addPremio(premio) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('premios', 'readwrite');
      const req = tx.objectStore('premios').add(premio);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async updatePremio(premio) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('premios', 'readwrite');
      tx.objectStore('premios').put(premio);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deletePremio(id) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('premios', 'readwrite');
      tx.objectStore('premios').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getPremios(region = null) {
    const store = await this._tx('premios');
    return new Promise((resolve, reject) => {
      const result = [];
      const cursor = store.openCursor();
      // Normalizar la región solicitada para comparación tolerante
      const regionNorm = region ? (typeof normalizarRegion === 'function' ? normalizarRegion(region) : region) : null;
      cursor.onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) {
          const v = cur.value;
          const vRegionNorm = typeof normalizarRegion === 'function' ? normalizarRegion(v.region) : v.region;
          if (!regionNorm || vRegionNorm === regionNorm || v.region === region) result.push(v);
          cur.continue();
        } else {
          result.sort((a, b) => (a.orden || 0) - (b.orden || 0));
          resolve(result);
        }
      };
      cursor.onerror = () => reject(cursor.error);
    });
  },

  // Devuelve TODOS los premios sin filtrar — útil para diagnóstico
  async getAllPremiosRaw() {
    const store = await this._tx('premios');
    return new Promise((resolve, reject) => {
      const result = [];
      const cursor = store.openCursor();
      cursor.onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { result.push(cur.value); cur.continue(); } else resolve(result);
      };
      cursor.onerror = () => reject(cursor.error);
    });
  },

  async addGanador(ganador) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('ganadores', 'readwrite');
      const req = tx.objectStore('ganadores').add(ganador);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async getGanadores(region = null) {
    const store = await this._tx('ganadores');
    return new Promise((resolve, reject) => {
      const result = [];
      const source = region ? store.index('region').openCursor(IDBKeyRange.only(region)) : store.openCursor();
      source.onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { result.push(cur.value); cur.continue(); }
        else resolve(result);
      };
      source.onerror = () => reject(source.error);
    });
  },

  async getGanadoresCedulas() {
    const todos = await this.getGanadores();
    return new Set(todos.map(g => g.cedula));
  },

  async clearGanadoresRegion(region) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('ganadores', 'readwrite');
      const store = tx.objectStore('ganadores');
      const idx = store.index('region');
      const cursor = idx.openCursor(IDBKeyRange.only(region));
      cursor.onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { cur.delete(); cur.continue(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearGanadores() {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('ganadores', 'readwrite');
      tx.objectStore('ganadores').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async setConfig(key, value) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('config', 'readwrite');
      tx.objectStore('config').put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getConfig(key, defaultVal = null) {
    const store = await this._tx('config');
    return new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : defaultVal);
      req.onerror = () => reject(req.error);
    });
  },

  async resetTodo() {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(['participantes', 'premios', 'ganadores'], 'readwrite');
      tx.objectStore('participantes').clear();
      tx.objectStore('premios').clear();
      tx.objectStore('ganadores').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};
