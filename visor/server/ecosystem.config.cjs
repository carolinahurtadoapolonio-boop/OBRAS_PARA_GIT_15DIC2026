// PM2: pm2 start ecosystem.config.cjs && pm2 save
// API de obras del visor /OBRAS/: lee reportes_ps (solo lectura). Credenciales en .env (al lado).
module.exports = {
  apps: [{
    name: 'obras-api',
    script: 'obras-api.mjs',
    cwd: __dirname,
    instances: 1,
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3051,
      HOST: '127.0.0.1',
      API_BASE: '/obras-api',
      CORS_ORIGINS: 'https://plataformasobse.info',
      CACHE_SEGUNDOS: 60
    }
  }]
};
