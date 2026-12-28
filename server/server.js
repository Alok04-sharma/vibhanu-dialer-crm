require('dotenv').config();
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const leadRoutes = require('./routes/leadRoutes');
const callRoutes = require('./routes/callRoutes');
const initDialerSocket = require('./sockets/dialerSocket');

connectDB();

const app = express();
const server = http.createServer(app);

const exactAllowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'https://vibhanu-dialer-crm.vercel.app',
  ...(process.env.CLIENT_URL || '').split(','),
]
  .map((url) => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const isLocalDevOrigin = (origin) =>
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

const isVercelPreviewOrigin = (origin) =>
  /^https:\/\/vibhanu-dialer-[a-z0-9-]+\.vercel\.app$/i.test(origin);

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  return (
    exactAllowedOrigins.includes(cleanOrigin) ||
    isLocalDevOrigin(cleanOrigin) ||
    isVercelPreviewOrigin(cleanOrigin)
  );
};

const corsOriginCheck = (origin, callback) => {
  if (isOriginAllowed(origin)) {
    return callback(null, true);
  }
  const err = new Error(`Not allowed by CORS: ${origin}`);
  err.status = 403;
  return callback(err);
};

const corsOptions = {
  origin: corsOriginCheck,
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'), {
    setHeaders: (res) => {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Range, Accept-Ranges, Content-Length'
      );
    },
  })
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'vibhanu-dialer-crm' });
});

app.use('/api/auth', authRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/calls', callRoutes);

app.use((err, req, res, next) => {
  console.error('Server Error:', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      message: 'Recording file exceeds the 15 MB limit.',
    });
  }
  res
    .status(err.status || 500)
    .json({ message: err.message || 'Internal Server Error' });
});

const io = new Server(server, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

initDialerSocket(io);

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
