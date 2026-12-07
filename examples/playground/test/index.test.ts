import { getDoStub } from "cffn";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

import { Counter } from "../src/counter.ts";

const readMessage = async (socket: WebSocket) => {
    const { promise, resolve } = Promise.withResolvers<string>();

    socket.addEventListener("message", (event) => {
        resolve(String(event.data));
    });

    return await promise;
};

describe("playground worker", () => {
    it("increments and reports the counter state", async () => {
        const increment = await exports.default.fetch(
            "https://example.com/increment?name=demo&by=2",
            { method: "POST" }
        );

        await expect(increment.json()).resolves.toStrictEqual({
            hits: 2,
            total: 2,
        });

        const state = await exports.default.fetch(
            "https://example.com/?name=demo"
        );

        await expect(state.json()).resolves.toMatchObject({
            name: "demo",
            state: {
                greeting: "Hello",
                hits: 2,
                total: 2,
            },
        });
    });

    it("keeps named instances separate", async () => {
        await exports.default.fetch(
            "https://example.com/increment?name=alice&by=1",
            { method: "POST" }
        );

        const response = await exports.default.fetch(
            "https://example.com/?name=bob"
        );

        await expect(response.json()).resolves.toMatchObject({
            name: "bob",
            state: { hits: 0, total: 0 },
        });
    });

    it("echoes a WebSocket message through the Durable Object", async () => {
        const response = await exports.default.fetch(
            "https://example.com/ws?name=socket",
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

    it("runs the scheduled alarm", async () => {
        const counter = getDoStub(Counter, env.COUNTER, "alarm");

        await counter.increment(3);
        await counter.scheduleReset(0);

        const ran = await runDurableObjectAlarm(
            env.COUNTER.get(env.COUNTER.idFromName("alarm"))
        );

        expect(ran).toBeTruthy();
        await expect(counter.state()).resolves.toMatchObject({ hits: 0 });
    });
});
