import { runDurableObjectAlarm } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

import { readMessage } from "./read-message.ts";

describe("bare durable object", () => {
    it("increments through native class RPC", async () => {
        const increment = await exports.default.fetch(
            "https://example.com/bare/increment?name=bare-demo&by=2",
            { method: "POST" }
        );

        await expect(increment.json()).resolves.toStrictEqual({
            hits: 2,
            total: 2,
        });

        const state = await exports.default.fetch(
            "https://example.com/bare?name=bare-demo"
        );

        await expect(state.json()).resolves.toMatchObject({
            name: "bare-demo",
            state: { hits: 2, total: 2 },
        });
    });

    it("keeps named instances separate", async () => {
        await exports.default.fetch(
            "https://example.com/bare/increment?name=bare-alice&by=1",
            { method: "POST" }
        );

        const response = await exports.default.fetch(
            "https://example.com/bare?name=bare-bob"
        );

        await expect(response.json()).resolves.toMatchObject({
            state: { hits: 0, total: 0 },
        });
    });

    it("serves the class fetch handler", async () => {
        const response = await exports.default.fetch(
            "https://example.com/bare/fetch?name=bare-fetch"
        );

        await expect(response.json()).resolves.toMatchObject({
            method: "GET",
            url: "https://example.com/bare/fetch?name=bare-fetch",
            hits: 0,
        });
    });

    it("echoes a WebSocket message through the class handler", async () => {
        const response = await exports.default.fetch(
            "https://example.com/bare/ws?name=bare-socket",
            { headers: { Upgrade: "websocket" } }
        );

        const socket = response.webSocket;

        expect(response.status).toBe(101);

        if (socket === null) {
            throw new Error("expected a WebSocket");
        }

        socket.accept();

        const received = readMessage(socket);

        socket.send("ping");

        await expect(received).resolves.toBe(
            JSON.stringify({ type: "count", hits: 1, received: "ping" })
        );
    });

    it("runs the class alarm", async () => {
        await exports.default.fetch(
            "https://example.com/bare/increment?name=bare-alarm&by=3",
            { method: "POST" }
        );
        await exports.default.fetch(
            "https://example.com/bare/schedule?name=bare-alarm&delayMs=0",
            { method: "POST" }
        );

        const ran = await runDurableObjectAlarm(
            exports.BareCounter.getByName("bare-alarm")
        );

        expect(ran).toBeTruthy();

        const state = await exports.default.fetch(
            "https://example.com/bare?name=bare-alarm"
        );

        await expect(state.json()).resolves.toMatchObject({
            state: { hits: 0, total: 3 },
        });
    });
});
