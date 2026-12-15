/** Client state plus the socket connection. The server is the source of truth. */
export const socket = window.io();

export const store = {
  state: null,
  clockOffset: 0,
  // sessionStorage is per tab, so each tab can act as a different user.
  userId: new URLSearchParams(location.search).get('as') || sessionStorage.getItem('smartbid.user') || 'maya',
  now() { return Date.now() + this.clockOffset; },
  setUser(id) {
    this.userId = id;
    sessionStorage.setItem('smartbid.user', id);
    socket.emit('identify', id);
  },
};

export function send(event, payload) {
  return new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (timeout, reply) =>
      resolve(timeout ? { ok: false, error: 'No response from the server.' } : reply));
  });
}
