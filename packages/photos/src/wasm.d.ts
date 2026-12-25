export type Memory = { readonly buffer: ArrayBuffer; grow: (pages: number) => number }

declare global {
  namespace WebAssembly {
    const Module: new (bytes: Uint8Array) => object
    const Instance: new (module: object) => { readonly exports: unknown }
  }
}
