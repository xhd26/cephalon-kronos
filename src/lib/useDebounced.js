import { useEffect, useState } from 'react';

// The value, but only after it has stopped changing for `ms`. Used for search
// boxes so a list is not re-filtered on every keystroke.
export function useDebounced(value, ms = 150) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (value === v) return undefined;
    // Clearing the box should feel instant.
    if (!value) { setV(value); return undefined; }
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
