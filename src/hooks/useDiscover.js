import { useState, useEffect, useRef } from 'react';
import { api } from '../lib/api';
import { calculateTopCreators } from '../utils/calculateTopCreators';

export function useDiscover(currentUser) {
  const [discoverVideos, setDiscoverVideos] = useState([]);
  const discoverVideosRef = useRef([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [topCreators, setTopCreators] = useState([]);

  useEffect(() => {
    discoverVideosRef.current = discoverVideos;
  }, [discoverVideos]);

  useEffect(() => {
    if (!currentUser) {
      setDbCategories([]);
      setDiscoverVideos([]);
      setTopCreators([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const [cats, videos] = await Promise.all([api.getCategories(), api.getDiscover()]);
        if (cancelled) return;
        setDbCategories(Array.isArray(cats) ? cats : []);
        const uniqueVids = (videos || []).filter((vid) => vid && vid.id);
        setDiscoverVideos(uniqueVids);
        setTopCreators(calculateTopCreators(uniqueVids));
      } catch (error) {
        console.error('Discover fetch failed:', error);
        if (!cancelled) {
          setDiscoverVideos([]);
          setTopCreators([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  return { discoverVideos, discoverVideosRef, dbCategories, topCreators };
}
