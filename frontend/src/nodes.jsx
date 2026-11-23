import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, readJSON } from './api.js';
import { useAuth } from './auth.jsx';

const OFFLINE_QUEUE_KEY = 'kopdes_offline_queue_v1';

function countLocalQueue(kode) {
  if (!kode) return 0;
  const list = readJSON(OFFLINE_QUEUE_KEY, []);
  return Array.isArray(list) ? list.filter((x) => x && x.node_kode === kode).length : 0;
}

// Metadata tampilan 5 node DIY (label terminal, region, ip, ping default).
// Nilai hidup (online/ping/ip) selalu diutamakan dari GET /api/nodes.
export const NODE_META = {
  'NODE-1': { id: 'NODE-1', nama: 'Gudang Pusat Umbulharjo', region: 'Kota Yogyakarta', terminal: 'Master Hub Umbulharjo (Kota YK)', ip: '103.11.20.1', ping: 12 },
  'NODE-2': { id: 'NODE-2', nama: 'Gerai Depok', region: 'Sleman', terminal: 'Terminal Kasir 01 - Kopdes Kec. Depok, Sleman', ip: '192.168.2.1', ping: 18 },
  'NODE-3': { id: 'NODE-3', nama: 'Gerai Sewon', region: 'Bantul', terminal: 'Terminal Kasir 01 - Kopdes Kec. Sewon, Bantul', ip: '192.168.3.1', ping: 24 },
  'NODE-4': { id: 'NODE-4', nama: 'Gerai Wates', region: 'Kulon Progo', terminal: 'Terminal Kasir 01 - Kopdes Kec. Wates, Kulon Progo', ip: '192.168.4.1', ping: 38 },
  'NODE-5': { id: 'NODE-5', nama: 'Gerai Wonosari', region: 'Gunungkidul', terminal: 'Terminal Kasir 01 - Kopdes Kec. Wonosari, Gunungkidul', ip: '192.168.5.1', ping: 42 },
};

export const NODE_ORDER = ['NODE-1', 'NODE-2', 'NODE-3', 'NODE-4', 'NODE-5'];

export function metaOf(kode) {
  return NODE_META[kode] || { id: kode, nama: kode, region: '', terminal: kode, ip: '', ping: 0 };
}

// Heartbeat node: poll GET /api/nodes tiap 10 detik + tersedia refresh() untuk
// dipanggil setelah aksi (checkout, sync, dsb). Saat node user OFFLINE, jumlah
// antrean diambil dari GET /api/nodes/:kode/queue.
const POLL_INTERVAL_MS = 10000;

const NodesContext = createContext(null);

export function NodesProvider({ children }) {
  const { user } = useAuth();
  const [nodes, setNodes] = useState([]);
  const nodesRef = useRef([]);
  const [pending, setPending] = useState(0);
  const serverPendingRef = useRef(0);

  const kode = user?.cabang_kode || null;

  const refresh = useCallback(async () => {
    let list = null;
    try {
      const data = await api.get('/api/nodes');
      if (Array.isArray(data)) list = data;
    } catch {
      /* server belum siap: pertahankan snapshot terakhir */
    }
    if (list !== null) {
      nodesRef.current = list;
      setNodes(list);
    }
    const activeList = list !== null ? list : nodesRef.current;

    let queueCount = 0;
    if (kode) {
      const mine = activeList.find((n) => n.kode === kode || n.id === kode);
      if (mine && mine.online === false) {
        try {
          const q = await api.get(`/api/nodes/${kode}/queue`);
          queueCount = Number(q?.pending || 0);
        } catch {
          queueCount = 0;
        }
      }
    }
    serverPendingRef.current = queueCount;
    setPending(queueCount + countLocalQueue(kode));
  }, [kode]);

  useEffect(() => {
    if (!user) {
      nodesRef.current = [];
      setNodes([]);
      setPending(0);
      serverPendingRef.current = 0;
      return undefined;
    }
    refresh();
    const t = setInterval(refresh, POLL_INTERVAL_MS);
    const onQueueChanged = () => {
      setPending(serverPendingRef.current + countLocalQueue(kode));
    };
    window.addEventListener('kopdes:queue-updated', onQueueChanged);
    window.addEventListener('storage', onQueueChanged);
    return () => {
      clearInterval(t);
      window.removeEventListener('kopdes:queue-updated', onQueueChanged);
      window.removeEventListener('storage', onQueueChanged);
    };
  }, [user, kode, refresh]);

  const setNodeOnline = useCallback(
    async (targetKode, online) => {
      if (!targetKode) return;
      await api.post(`/api/nodes/${targetKode}/status`, { online });
      await refresh();
    },
    [refresh]
  );

  const toggleOnline = useCallback(
    async (online) => {
      if (!kode) return;
      await setNodeOnline(kode, online);
    },
    [kode, setNodeOnline]
  );

  const getNode = useCallback(
    (k) => nodes.find((n) => n.kode === k || n.id === k) || null,
    [nodes]
  );

  const isOnline = useCallback(
    (k) => {
      const n = nodes.find((x) => x.kode === k || x.id === k);
      return n ? n.online !== false : true;
    },
    [nodes]
  );

  const value = useMemo(
    () => ({ nodes, pending, refresh, toggleOnline, setNodeOnline, getNode, isOnline }),
    [nodes, pending, refresh, toggleOnline, setNodeOnline, getNode, isOnline]
  );

  return <NodesContext.Provider value={value}>{children}</NodesContext.Provider>;
}

export function useNodes() {
  const ctx = useContext(NodesContext);
  if (!ctx) throw new Error('useNodes harus dipakai di dalam NodesProvider');
  return ctx;
}
