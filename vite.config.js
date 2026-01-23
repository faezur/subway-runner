import { NodeGlobalsPolyfillPlugin } from '@esbuild-plugins/node-globals-polyfill';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import nodePolyfills from 'rollup-plugins-polyfills-rode';

const fromProject = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const base = env.VITE_BASE_URL || '/';
    const devPort = Number(env.VITE_PORT || 5173);
    const previewPort = Number(env.VITE_PREVIEW_PORT || 4173);
    const hmrClientPort = Number(env.VITE_HMR_CLIENT_PORT || devPort);

    return {
        base,
        server: {
            host: '0.0.0.0',
            port: devPort,
            strictPort: false,
            open: false,
            cors: true,
            allowedHosts: true,
            hmr: {
                clientPort: hmrClientPort,
            },
        },
        preview: {
            host: '0.0.0.0',
            port: previewPort,
            strictPort: false,
            allowedHosts: true,
        },
        define: {
            'process.env': {
                NODE_ENV: mode === 'production' ? 'production' : 'development',
                VITE_BASE_URL: base,
            },
            global: 'globalThis',
        },
        optimizeDeps: {
            esbuildOptions: {
                define: {
                    global: 'globalThis',
                },
                plugins: [
                    NodeGlobalsPolyfillPlugin({
                        process: true,
                        buffer: true,
                    }),
                ],
            },
        },
        resolve: {
            alias: {
                '@': fromProject('./src'),
                '@game': fromProject('./src/game'),
                '@web3': fromProject('./src/web3'),
                '@assets': fromProject('./public'),
            },
        },
        build: {
            target: 'es2022',
            sourcemap: false,
            assetsInlineLimit: 4096,
            chunkSizeWarningLimit: 700,
            rollupOptions: {
                plugins: [
                    nodePolyfills(),
                ],
                output: {
                    manualChunks(id) {
                        if (id.includes('/node_modules/three/'))
                            return 'three-engine';
                        return undefined;
                    },
                },
            },
        },
    };
});