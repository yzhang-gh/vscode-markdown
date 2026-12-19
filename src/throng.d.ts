// The extension uses classic Node module resolution, which cannot read this ESM subpath export.
declare module "@mattbusel/throng-review/coordinates" {
  export function patchCoordinates(
    patch: string,
  ): Generator<{ type: "added" | "context"; newLine: number } | { type: "removed"; newLine: null }>;
}
