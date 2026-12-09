import { createTestDoCtx } from "@cffn/cffn";
import { describe, expect, it } from "vite-plus/test";

import { Counter } from "../src/do.server.ts";

describe(Counter, () => {
    it("increments hits and persists the total", async () => {
        const counter = createTestDoCtx(Counter);

        await counter.ready;

        await expect(counter.call("increment", 2)).resolves.toStrictEqual({
            hits: 2,
            total: 2,
        });
        await expect(counter.ctx.storage.get("total")).resolves.toBe(2);
    });
});
