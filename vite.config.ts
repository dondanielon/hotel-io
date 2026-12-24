import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  // Set the third parameter to '' to load all env regardless of the `VITE_` prefix.
  const env = loadEnv(mode, process.cwd());

  return {
    server: {
      port: 3000,
    },
    build: {
      target: "esnext",
    },
    resolve: {
      alias: {
        "@root": "/src",
        "@config": "/src/config",
        "@core": "/src/core",
        "@entities": "/src/entities",
        "@managers": "/src/managers",
        "@shaders": "/src/shaders",
        "@stores": "/src/stores",
        "@ui": "/src/ui",
        "@utils": "/src/utils",
        "@vfx": "/src/vfx",
      },
    },
    // Expose env variables to the client
    define: {
      "process.env": env,
    },
  };
});
