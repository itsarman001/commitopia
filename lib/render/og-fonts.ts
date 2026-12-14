import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Load the bundled OG fonts once at module scope, as required by `ImageResponse`. */
const [youngSerif, karlaRegular, karlaSemiBold] = await Promise.all([
  readFile(join(process.cwd(), "assets", "fonts", "YoungSerif-Regular.ttf")),
  readFile(join(process.cwd(), "assets", "fonts", "Karla-Regular.ttf")),
  readFile(join(process.cwd(), "assets", "fonts", "Karla-SemiBold.ttf")),
]);

export const OG_FONTS = [
  { name: "Young Serif", data: youngSerif, style: "normal" as const, weight: 400 as const },
  { name: "Karla", data: karlaRegular, style: "normal" as const, weight: 400 as const },
  { name: "Karla", data: karlaSemiBold, style: "normal" as const, weight: 600 as const },
];
