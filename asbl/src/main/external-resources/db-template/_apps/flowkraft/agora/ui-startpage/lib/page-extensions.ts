/** Which files are pages. `page.dev.tsx` is one for `next dev` alone: the Agora we ship is built without it. */
export const pageExtensionsOf = (mode: string | undefined) =>
  [...(mode === "development" ? ["dev.tsx"] : []), "tsx", "ts", "jsx", "js"];
