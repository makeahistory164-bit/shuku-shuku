export function generateUuid(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === 'function') {
    return randomUUID.call(globalThis.crypto);
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    const variant = char === 'x' ? value : (value & 0x3) | 0x8;
    return variant.toString(16);
  });
}

export function nowMs(): number {
  return Date.now();
}
