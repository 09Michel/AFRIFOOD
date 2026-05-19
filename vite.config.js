import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import react from '@vitejs/plugin-react'
import { createServer } from 'http'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

// ─── Module-level singleton — ensures only ONE API server starts ──────────────
let _apiServer = null
let _apiPort = 3001

function localApiPlugin() {
  return {
    name: 'local-api-server',
    configureServer() {
      // Already running — skip on hot reloads
      if (_apiServer) return

      const server = createServer(async (req, res) => {
        if (!req.url?.startsWith('/api/')) {
          res.writeHead(404)
          res.end()
          return
        }

        let body = ''
        req.on('data', chunk => { body += chunk })
        req.on('end', async () => {
          try {
            const handlerPath = resolve('./api' + req.url.replace('/api', '') + '.js')
            const handlerUrl = pathToFileURL(handlerPath).href + '?t=' + Date.now()
            const { default: handler } = await import(handlerUrl)

            let statusCode = 200
            const mockReq = {
              method: req.method,
              headers: req.headers,
              body: body ? JSON.parse(body) : {},
            }
            const mockRes = {
              status(code) { statusCode = code; return mockRes },
              json(data) {
                const json = JSON.stringify(data)
                res.writeHead(statusCode, {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
                })
                res.end(json)
              },
            }
            await handler(mockReq, mockRes)
          } catch (err) {
            console.error('[local-api] Error:', err)
            res.writeHead(500, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: err.message }))
          }
        })
      })

      // Try ports starting at 3001; skip if already bound
      const tryListen = (port) => {
        server.once('error', (err) => {
          if (err.code === 'EADDRINUSE') {
            tryListen(port + 1)
          } else {
            console.error('[local-api] Fatal error:', err)
          }
        })
        server.listen(port, () => {
          _apiServer = server
          _apiPort = port
          console.log(`  ➜  API Dev Server: http://localhost:${port}/api/*`)
        })
      }
      tryListen(3001)
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load ALL .env vars (empty prefix = no filter) and inject into process.env
  // so our local API server plugin (Node.js context) can read GEMINI_API_KEY etc.
  const env = loadEnv(mode, process.cwd(), '')
  Object.assign(process.env, env)

  return {
    plugins: [
      react(),
      localApiPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'maskable-icon.png'],
        manifest: {
          name: 'AfriFood - African Recipe Platform',
          short_name: 'AfriFood',
          description: 'Authentic African Recipes and Culinary Heritage',
          theme_color: '#462009',
          background_color: '#FEFEFE',
          display: 'standalone',
          icons: [
            { src: 'pwa-192x192.png',           sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png',           sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png',  sizes: '512x512', type: 'image/png', purpose: 'maskable' }
          ]
        }
      })
    ],
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        }
      }
    }
  }
})
