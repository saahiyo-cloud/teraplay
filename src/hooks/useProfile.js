import { useState, useEffect } from 'react';
import { api } from '../lib/api';

export function useProfile(currentUser) {
  const [userProfile, setUserProfile] = useState(null);

  useEffect(() => {
    if (!currentUser) {
      setUserProfile(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const data = await api.getProfile();
        if (cancelled) return;
        if (data) {
          setUserProfile(data);
        } else {
          setUserProfile({
            username: currentUser.displayName || 'User',
            email: currentUser.email || '',
            tier: 'Premium Pro',
            avatar:
              currentUser.photoURL ||
              'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
          });
        }
      } catch (e) {
        console.error('Failed to load profile:', e);
        if (!cancelled) {
          setUserProfile({
            username: currentUser.displayName || 'User',
            email: currentUser.email || '',
            tier: 'Premium Pro',
            avatar: currentUser.photoURL || null,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  return { userProfile, setUserProfile };
}
