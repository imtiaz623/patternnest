const KEY = 'pn_cart';
export const getCart = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(c) ? c.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const save = (c) => { try { localStorage.setItem(KEY, JSON.stringify([...new Set(c)])); } catch {} document.dispatchEvent(new Event('cart:change')); };
export const addToCart = (id) => { const c = getCart(); if (!c.includes(id)) { c.push(id); save(c); return true; } return false; };
export const removeFromCart = (id) => save(getCart().filter((x) => x !== id));
export const clearCart = () => save([]);
