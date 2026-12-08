import { DurableObject } from "cloudflare:workers";

/**
 * A plain Durable Object, written without `@cffn/cffn`.
 *
 * State lives in private class fields, RPC methods are ordinary public
 * methods, and lifecycle hooks are overrides on the class.
 * `blockConcurrencyWhile` in the constructor replaces `init`.
 */
export class BareCounter extends DurableObject<Env> {
    #hits = 0;

    #total = 0;

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);

        void this.ctx.blockConcurrencyWhile(async () => {
            this.#total = (await this.ctx.storage.get<number>("total")) ?? 0;
        });
    }

    async increment(by: number) {
        this.#hits += by;
        this.#total += by;
        await this.ctx.storage.put("total", this.#total);

        return { hits: this.#hits, total: this.#total };
    }

    state() {
        return {
            id: this.ctx.id.toString(),
            hits: this.#hits,
            total: this.#total,
        };
    }

    async reset() {
        this.#hits = 0;
        this.#total = 0;
        await this.ctx.storage.delete("total");
    }

    async scheduleReset(delayMs: number) {
        const scheduledAt = Date.now() + Math.max(0, delayMs);

        await this.ctx.storage.setAlarm(scheduledAt);

        return { scheduledAt };
    }

    alarm() {
        this.#hits = 0;
    }

    fetch(request: Request) {
        if (request.headers.get("Upgrade") === "websocket") {
            const pair = new WebSocketPair();
            const [client, server] = Object.values(pair);

            this.ctx.acceptWebSocket(server);

            return new Response(null, { status: 101, webSocket: client });
        }

        return Response.json({
            id: this.ctx.id.toString(),
            method: request.method,
            url: request.url,
            hits: this.#hits,
        });
    }

    webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
        this.#hits += 1;
        ws.send(
            JSON.stringify({
                type: "count",
                hits: this.#hits,
                received:
                    message instanceof ArrayBuffer
                        ? new TextDecoder().decode(message)
                        : message,
            })
        );
    }
}
