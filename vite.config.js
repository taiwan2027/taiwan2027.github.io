// 開發與預覽伺服器一律不讓瀏覽器快取，重新整理就拿到最新版。
const noCache = { "Cache-Control": "no-store" };
// base 用相對路徑：建置結果放在任何子路徑或用 file:// 開都能載入。
export default { base: "./", server: { headers: noCache }, preview: { headers: noCache } };
