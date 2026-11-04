import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const STYLES = {
  success: { box: 'border-success bg-green-50 text-green-900', icon: '✓', label: 'Done' },
  error: { box: 'border-danger bg-red-50 text-red-900', icon: '!', label: 'Problem' },
  warning: { box: 'border-warning bg-amber-50 text-amber-900', icon: '!', label: 'Careful' },
  info: { box: 'border-secondary bg-sky-50 text-sky-900', icon: 'i', label: 'Note' },
};

const ToastContext = createContext(null);

// Lets non React code (like the api file) show a toast too.
let outside = () => {};
export const toast = (type, message) => outside(type, message);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const show = useCallback((type, message) => {
    const id = Math.random().toString(36).slice(2);
    setItems((list) => [...list, { id, type: STYLES[type] ? type : 'info', message }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 4500);
  }, []);

  useEffect(() => {
    outside = show;
    return () => { outside = () => {}; };
  }, [show]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="fixed right-4 top-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {items.map((t) => {
          const s = STYLES[t.type];
          return (
            <div key={t.id} className={`flex items-start gap-3 rounded-lg border-l-4 px-4 py-3 text-sm shadow-lg ${s.box}`}>
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold">{s.icon}</span>
              <div>
                <div className="font-semibold">{s.label}</div>
                <div>{t.message}</div>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

// useToast()('success', 'Saved')
export const useToast = () => useContext(ToastContext);
