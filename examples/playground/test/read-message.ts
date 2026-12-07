export const readMessage = async (socket: WebSocket) => {
    const { promise, resolve } = Promise.withResolvers<string>();

    socket.addEventListener("message", (event) => {
        resolve(String(event.data));
    });

    return await promise;
};
