/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { getDoStub } from "./durable-object-stub.ts";
import { defineDurableObject } from "./durable-object.ts";

const Counter = defineDurableObject({
    vars: () => ({ hits: 0 }),
    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;

            return ctx.vars.hits;
        },
        greeting(ctx) {
            return ctx.env.GREETING;
        },
        profile() {
            return { id: "counter" };
        },
    },
});

const createId = (name = "global"): DurableObjectId => ({
    toString: () => name,
    equals: (other) => other.toString() === name,
    name,
});

const createStub = () => ({
    increment: vi.fn(async (by: number) => await Promise.resolve(by)),
    greeting: vi.fn(async () => await Promise.resolve("hello")),
    profile: vi.fn(async () => await Promise.resolve({ id: "counter" })),
});

describe(getDoStub, () => {
    it("resolves names through the namespace and returns a typed stub", async () => {
        const id = createId();
        const stub = createStub();

        const namespace = {
            idFromName: vi.fn(() => id),
            get: vi.fn(() => stub),
        };

        const counter = getDoStub(Counter, namespace, "global");

        expect(namespace.idFromName).toHaveBeenCalledWith("global");
        expect(namespace.get).toHaveBeenCalledWith(id, undefined);
        expect(counter).toBe(stub);

        const value: Promise<number> = counter.increment(2);
        const name: Promise<string> = counter.greeting();
        const profile: Promise<{ id: string }> = counter.profile();

        expectTypeOf(counter.increment).toEqualTypeOf<
            (by: number) => Promise<number>
        >();
        expectTypeOf(counter.profile).toEqualTypeOf<
            () => Promise<{ id: string }>
        >();

        await expect(value).resolves.toBe(2);
        await expect(name).resolves.toBe("hello");
        await expect(profile).resolves.toStrictEqual({ id: "counter" });
    });

    it("accepts a pre-built DurableObjectId", () => {
        const id = createId("fixed");
        const stub = createStub();

        const namespace = {
            idFromName: vi.fn(() => createId()),
            get: vi.fn(() => stub),
        };

        const counter = getDoStub(Counter, namespace, id);

        expect(namespace.idFromName).not.toHaveBeenCalled();
        expect(namespace.get).toHaveBeenCalledWith(id, undefined);
        expect(counter).toBe(stub);
    });

    it("supports newUniqueId and idFromString targets", () => {
        const id = createId("generated");
        const stub = createStub();

        const namespace = {
            idFromName: vi.fn(() => createId()),
            newUniqueId: vi.fn(() => id),
            idFromString: vi.fn(() => id),
            get: vi.fn(() => stub),
        };

        const unique = getDoStub(Counter, namespace, { newUniqueId: {} });
        expect(namespace.newUniqueId).toHaveBeenCalledWith({});
        expect(namespace.get).toHaveBeenCalledWith(id, undefined);
        expect(unique).toBe(stub);

        const parsed = getDoStub(Counter, namespace, {
            idFromString: "abc123",
        });

        expect(namespace.idFromString).toHaveBeenCalledWith("abc123");
        expect(parsed).toBe(stub);
    });

    it("works with an already typed namespace", async () => {
        type CounterInstance = InstanceType<typeof Counter>;

        const id = createId();
        const stub = createStub();

        const namespace = {
            idFromName: vi.fn(() => id),
            get: vi.fn(() => stub),
        } as unknown as DurableObjectNamespace<CounterInstance>;

        const counter = getDoStub(namespace, "global");
        const value: Promise<number> = counter.increment(1);

        expect(counter).toBe(stub);
        await expect(value).resolves.toBe(1);
    });

    it("exposes the platform fetch and connect surface", () => {
        const namespace = {
            idFromName: vi.fn(() => createId()),
            get: vi.fn(() => ({})),
        };

        const counter = getDoStub(Counter, namespace, "global");

        expectTypeOf(counter.fetch).toEqualTypeOf<
            (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
        >();
        expectTypeOf(counter.connect).toEqualTypeOf<
            (address: SocketAddress | string, options?: SocketOptions) => Socket
        >();
    });

    it("infers the RPC surface and rejects invalid calls", () => {
        const id = createId();

        const namespace = {
            idFromName: vi.fn(() => id),
            get: vi.fn(() => ({})),
        };

        const counter = getDoStub(Counter, namespace, "global");

        const assertInvalidCalls = (target: typeof counter) => {
            // @ts-expect-error increment takes a number
            void target.increment("two");
            // @ts-expect-error the method does not exist
            void target.missing();
            // @ts-expect-error profile takes no arguments
            void target.profile("extra");
        };

        expect(assertInvalidCalls).toBeTypeOf("function");
    });

    it("reports namespaces that cannot allocate or parse ids", () => {
        const namespace = {
            idFromName: vi.fn(() => createId()),
            get: vi.fn(() => ({})),
        };

        expect(() =>
            getDoStub(Counter, namespace, { newUniqueId: {} })
        ).toThrow(/does not implement newUniqueId/u);
        expect(() =>
            getDoStub(Counter, namespace, { idFromString: "abc123" })
        ).toThrow(/does not implement idFromString/u);
    });

    it("forwards get options to the namespace", () => {
        const id = createId();
        const stub = createStub();

        const namespace = {
            idFromName: vi.fn(() => id),
            get: vi.fn(() => stub),
        };

        const options = {} as DurableObjectNamespaceGetDurableObjectOptions;

        expect(getDoStub(Counter, namespace, "global", options)).toBe(stub);
        expect(namespace.get).toHaveBeenCalledWith(id, options);
    });
});
