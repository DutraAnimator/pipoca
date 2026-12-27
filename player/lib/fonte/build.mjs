import * as esbuild from "esbuild";
const outdir = process.argv[2] || "dist";
await esbuild.build({
  entryPoints: { "audio-compat": "src/audioCompat.js" },
  bundle: true, format: "esm", splitting: true, minify: true, target: ["chrome87"],
  outdir, chunkNames: "chunk-[hash]", legalComments: "linked", logLevel: "info"
});
