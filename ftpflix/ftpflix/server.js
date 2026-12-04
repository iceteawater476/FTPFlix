// Local server (works with LAN/private FTP servers). Usage: node server.js
const http = require('http'), fs = require('fs'), path = require('path');
const { handle } = require('./lib/core');
http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return handle(req, res);
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(path.join(__dirname, 'public', 'index.html')).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('FTPFlix → http://localhost:' + (process.env.PORT || 3000)));
