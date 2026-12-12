import { getDoStub } from "@cffn/cffn";
import { runDurableObjectAlarm } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

import { Counter } from "../src/counter.ts";
import { readMessage } from "./read-message.ts";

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
            "https://example.com/counter?name=demo"
        );

        await expect(state.json()).resolves.toMatchObject({
            hits: 2,
            total: 2,
        });
    });

    it("keeps named instances separate", async () => {
        await exports.default.fetch(
            "https://example.com/increment?name=alice&by=1",
            { method: "POST" }
        );

        const response = await exports.default.fetch(
            "https://example.com/counter?name=bob"
        );

        await expect(response.json()).resolves.toMatchObject({
            hits: 0,
            total: 0,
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

    it("rejects an invalid amount before the handler runs", async () => {
        const response = await exports.default.fetch(
            "https://example.com/increment?name=invalid&by=0",
            { method: "POST" }
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            error: "Validation failed",
        });
    });

    it("returns JSON for an unknown route", async () => {
        const response = await exports.default.fetch(
            "https://example.com/unknown"
        );

        expect(response.status).toBe(404);
        await expect(response.json()).resolves.toStrictEqual({
            error: "no route for GET /unknown",
        });
    });

    it("serves the Scalar reference and the OpenAPI document", async () => {
        const reference = await exports.default.fetch("https://example.com/");

        expect(reference.status).toBe(200);
        expect(reference.headers.get("content-type")).toContain("text/html");
        await expect(reference.text()).resolves.toContain("scalar");

        const document = await exports.default.fetch(
            "https://example.com/openapi.json"
        );

        await expect(document.json()).resolves.toMatchObject({
            openapi: "3.1.0",
            info: { title: "cffn playground API" },
            paths: { "/counter": {} },
        });
    });

    it("runs the scheduled alarm", async () => {
        const counter = getDoStub(Counter, exports.Counter, "alarm");

        await counter.increment(3);
        await counter.scheduleReset(0);

        const ran = await runDurableObjectAlarm(
            exports.Counter.get(exports.Counter.idFromName("alarm"))
        );

        expect(ran).toBeTruthy();
        await expect(counter.state()).resolves.toMatchObject({ hits: 0 });
    });
});
