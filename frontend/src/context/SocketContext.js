// src/context/SocketContext.js
import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import io from 'socket.io-client';

const SOCKET_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

export const SocketContext = createContext({
  socket: null,
  isConnected: false,
  isConnecting: false,
});

export const useSocket = () => useContext(SocketContext);

export const SocketProvider = ({ children, token, role, userId }) => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    if (!token || !role || !userId) return;

    const newSocket = io(SOCKET_URL, {
      path: '/socket.io/',
      query: { role },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
      transports: ['websocket', 'polling'],
    });

    newSocket.on('connect', () => {
      console.log('Socket connected');
      setIsConnected(true);
      setIsConnecting(false);
      newSocket.emit('authenticate', { userId, role, token });
    });

    newSocket.on('connect_error', (err) => {
      console.log('Socket connection error:', err.message);
      setIsConnected(false);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [token, role, userId]);

  const value = useMemo(
    () => ({ socket, isConnected, isConnecting }),
    [socket, isConnected, isConnecting]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};
