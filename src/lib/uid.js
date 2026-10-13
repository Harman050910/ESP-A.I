/* Robust ID generator.
 *
 * `crypto.randomUUID()` only exists in secure contexts (https / localhost)
 * and modern browsers. On plain `http://<LAN-IP>` pages it is undefined,
 * which used to make `addKey()` throw and black-screen the whole app.
 * Never throw: fall back to Math.random-based ids so the app always works,
 * even from another device on the network.
 */
export function uid(prefix = "") {
  const rand = () =>
    Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  let tail = "";
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      tail = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    }
  } catch {
    tail = "";
  }
  if (!tail) tail = rand();
  return prefix ? `${prefix}_${tail}` : tail;
}

export const newKeyId = () => uid("key");