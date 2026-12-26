const jwt = require('jsonwebtoken');

const normalizePhone = (phone = '') => phone.replace(/\D/g, '').slice(-10);

const initDialerSocket = (io) => {
  // phone -> { socketId, phone, name }
  const receivers = new Map();
  // socketId -> peerSocketId (tracks active calls for clean disconnect)
  const activePeers = new Map();

  const broadcastOnlineReceivers = () => {
    const list = Array.from(receivers.values()).map(({ phone, name }) => ({
      phone,
      name,
    }));
    io.to('agents').emit('online-receivers', list);
  };

  const removeReceiverBySocket = (socket) => {
    let removed = false;
    for (const [key, val] of receivers.entries()) {
      if (val.socketId === socket.id) {
        receivers.delete(key);
        removed = true;
      }
    }
    socket.data.phone = null;
    if (removed) broadcastOnlineReceivers();
  };

  io.on('connection', (socket) => {
    const { token, role } = socket.handshake.auth || {};

    if (role === 'agent') {
      try {
        if (!token) throw new Error('Missing token');
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        socket.data.role = 'agent';
        socket.data.userId = decoded.id;
        socket.join('agents');
        socket.emit(
          'online-receivers',
          Array.from(receivers.values()).map(({ phone, name }) => ({ phone, name }))
        );
      } catch (err) {
        socket.emit('auth-error', { message: 'Invalid agent session' });
        socket.disconnect();
        return;
      }
    }

    socket.on('register-receiver', ({ phone, name }) => {
      const cleanPhone = normalizePhone(phone);
      if (!cleanPhone || cleanPhone.length < 6) {
        socket.emit('receiver-error', { message: 'Enter a valid phone number' });
        return;
      }

      removeReceiverBySocket(socket);

      socket.data.role = 'receiver';
      socket.data.phone = cleanPhone;

      receivers.set(cleanPhone, {
        socketId: socket.id,
        phone: cleanPhone,
        name: (name || 'Customer').trim(),
      });

      socket.emit('receiver-registered', {
        phone: cleanPhone,
        name: (name || 'Customer').trim(),
      });
      broadcastOnlineReceivers();
    });

    socket.on('unregister-receiver', () => {
      removeReceiverBySocket(socket);
      socket.emit('receiver-unregistered');
    });

    socket.on('call-user', ({ toPhone, offer, callerName, agentCode }) => {
      if (socket.data.role !== 'agent') return;

      const cleanPhone = normalizePhone(toPhone);
      const target = receivers.get(cleanPhone);

      if (!target) {
        socket.emit('call-unavailable', {
          phone: cleanPhone,
          message: `Number ${cleanPhone} is offline. Open Customer Phone page with this number.`,
        });
        return;
      }

      activePeers.set(socket.id, target.socketId);
      activePeers.set(target.socketId, socket.id);

      io.to(target.socketId).emit('incoming-call', {
        fromSocketId: socket.id,
        callerName: callerName || 'CRM Agent',
        agentCode: agentCode || '',
        phone: cleanPhone,
        offer,
      });

      socket.emit('call-ringing', {
        toSocketId: target.socketId,
        phone: cleanPhone,
        receiverName: target.name,
      });
    });

    socket.on('answer-call', ({ toSocketId, answer }) => {
      io.to(toSocketId).emit('call-answered', {
        fromSocketId: socket.id,
        answer,
      });
    });

    socket.on('reject-call', ({ toSocketId, reason }) => {
      activePeers.delete(socket.id);
      activePeers.delete(toSocketId);
      io.to(toSocketId).emit('call-rejected', {
        fromSocketId: socket.id,
        reason: reason || 'Call declined by customer',
      });
    });

    socket.on('ice-candidate', ({ toSocketId, candidate }) => {
      if (toSocketId && candidate) {
        io.to(toSocketId).emit('ice-candidate', {
          fromSocketId: socket.id,
          candidate,
        });
      }
    });

    socket.on('end-call', ({ toSocketId }) => {
      const peerId = toSocketId || activePeers.get(socket.id);
      activePeers.delete(socket.id);
      if (peerId) {
        activePeers.delete(peerId);
        io.to(peerId).emit('call-ended', { fromSocketId: socket.id });
      }
    });

    socket.on('disconnect', () => {
      const peerId = activePeers.get(socket.id);
      if (peerId) {
        activePeers.delete(socket.id);
        activePeers.delete(peerId);
        io.to(peerId).emit('call-ended', { fromSocketId: socket.id });
      }

      if (socket.data.role === 'receiver') {
        removeReceiverBySocket(socket);
      }
    });
  });
};

module.exports = initDialerSocket;
