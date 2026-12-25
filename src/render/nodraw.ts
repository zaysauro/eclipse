/** Materials ask for canvases when they are made. In the sculpting worker nothing is ever drawn, so hand out blank ones. */
const ctx: any = new Proxy({}, { get: (_t, k) => k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }) : () => ({}), set: () => true }); const el = () => ({ getContext: () => ctx, width: 1, height: 1, style: {} });
(globalThis as any).document ??= { createElement: el, createElementNS: el };
export {};
