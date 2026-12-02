// Runs first (in <head>): apply the supplier's saved light/dark choice before anything paints (3 Dec 2026).
// Kept as a file because the site's security policy blocks inline scripts.
try { var t = localStorage.getItem('dl_supplier_theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
