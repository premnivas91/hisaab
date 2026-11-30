module.exports = {
  apps: [
    {
      name: 'hisaab-api',
      cwd: './BACKEND',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        HOST: '127.0.0.1',
      },
      error_file: '/var/log/hisaab/api-error.log',
      out_file: '/var/log/hisaab/api-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
