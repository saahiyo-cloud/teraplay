import { useState, useEffect, useRef } from 'react';
import { api } from '../lib/api';

export function useHistory(currentUser) {
  const [history, setHistory] = useState([]);
  const historyRef = useRef([]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    if (!currentUser) {
      setHistory([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const data = await api.getHistory();
        if (cancelled) return;
        if (data) {
          setHistory(data);
        } else {
          const local = localStorage.getItem('teraplay_history');
          if (local) {
            try {
              const parsed = JSON.parse(local);
              if (parsed && parsed.length > 0) {
                await api.putHistory(parsed);
                if (!cancelled) setHistory(parsed);
                localStorage.removeItem('teraplay_history');
                return;
              }
            } catch (e) {
              console.error('Failed to parse local history: ', e);
            }
          }
          setHistory([]);
        }
      } catch (e) {
        console.error('Failed to load history:', e);
        if (!cancelled) setHistory([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const setHistoryInDb = (updated) => {
    setHistory(updated || []);
    if (currentUser) {
      api.putHistory(updated?.length ? updated : null).catch((err) =>
        console.error('Failed to save history:', err)
      );
    }
  };

  const handleRemoveHistoryItem = (id) => {
    const currentHistory = historyRef.current;
    const updated = currentHistory.filter((h) => String(h.id) !== String(id));
    setHistory(updated);
    if (currentUser) {
      api.putHistory(updated.length > 0 ? updated : null).catch((err) =>
        console.error('Failed to remove history item:', err)
      );
    }
  };

  const clearAllHistory = () => {
    setHistory([]);
    if (currentUser) {
      api.putHistory(null).catch((err) => console.error('Failed to clear history:', err));
    }
  };

  return { history, historyRef, setHistoryInDb, handleRemoveHistoryItem, clearAllHistory };
}
