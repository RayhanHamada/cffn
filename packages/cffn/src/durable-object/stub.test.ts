/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { getDoStub } from "./stub.ts";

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

const createNamespace = () => {
    const id = createId();
    const stub = createStub();

    return {
        id,
        stub,
        namespace: {
            idFromName: vi.fn(() => id),
            newUniqueId: vi.fn(() => id),
            idFromString: vi.fn(() => id),
            get: vi.fn(() => stub),
        },
    };
};

describe("Counter.stub()", () => {
    it("resolves names through the namespace and returns a typed stub", async () => {
        const { id, namespace, stub } = createNamespace();

        const counter = Counter.stub(namespace, "global");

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
        const { namespace, stub } = createNamespace();
        const id = createId("fixed");

        const counter = Counter.stub(namespace, id);

        expect(namespace.idFromName).not.toHaveBeenCalled();
        expect(namespace.get).toHaveBeenCalledWith(id, undefined);
        expect(counter).toBe(stub);
    });

    it("allocates through newUniqueId and forwards its options", () => {
        const { id, namespace, stub } = createNamespace();

        const counter = Counter.stub(namespace, {
            newUniqueId: { jurisdiction: "eu" },
        });

        expect(namespace.newUniqueId).toHaveBeenCalledWith({
            jurisdiction: "eu",
        });
        expect(namespace.get).toHaveBeenCalledWith(id, undefined);
        expect(counter).toBe(stub);
    });

    it("parses ids through idFromString", () => {
        const { namespace, stub } = createNamespace();

        const counter = Counter.stub(namespace, { idFromString: "abc123" });

        expect(namespace.idFromString).toHaveBeenCalledWith("abc123");
        expect(counter).toBe(stub);
    });

    it("forwards get options to the namespace", () => {
        const { id, namespace, stub } = createNamespace();
        const options = { locationHint: "weur" } as const;

        expect(Counter.stub(namespace, "global", options)).toBe(stub);
        expect(namespace.get).toHaveBeenCalledWith(id, options);
    });

    it("works with an already typed namespace through getDoStub", async () => {
        type CounterInstance = InstanceType<typeof Counter>;

        const { namespace } = createNamespace();

        const typedNamespace =
            namespace as unknown as DurableObjectNamespace<CounterInstance>;

        const counter = getDoStub(typedNamespace, "global");
        const value: Promise<number> = counter.increment(1);

        await expect(value).resolves.toBe(1);
    });

    it("forwards get options through getDoStub", () => {
        type CounterInstance = InstanceType<typeof Counter>;

        const { id, namespace, stub } = createNamespace();
        const options = { locationHint: "weur" } as const;

        const typedNamespace =
            namespace as unknown as DurableObjectNamespace<CounterInstance>;

        expect(getDoStub(typedNamespace, "global", options)).toBe(stub);
        expect(namespace.get).toHaveBeenCalledWith(id, options);
    });

    it("rejects the removed class-first getDoStub call", () => {
        const { namespace } = createNamespace();

        const assertInvalidCalls = () => {
            // @ts-expect-error the class form moved to Counter.stub()
            getDoStub(Counter, "global");
            // @ts-expect-error the class form moved to Counter.stub()
            getDoStub(Counter, namespace, "global");
        };

        expect(assertInvalidCalls).toBeTypeOf("function");
    });

    it("rejects namespaces missing id allocation or parsing", () => {
        const { id, stub } = createNamespace();

        const assertInvalidNamespaces = () => {
            // @ts-expect-error newUniqueId and idFromString are required
            Counter.stub({ idFromName: () => id, get: () => stub }, "global");
            // @ts-expect-error the namespace must expose get()
            Counter.stub({ idFromName: () => id }, "global");
        };

        expect(assertInvalidNamespaces).toBeTypeOf("function");
    });

    it("exposes the platform fetch and connect surface", () => {
        const { namespace } = createNamespace();

        const counter = Counter.stub(namespace, "global");

        // oxlint-disable-next-line typescript/unbound-method -- type-level assertion only.
        expectTypeOf(counter.fetch).toEqualTypeOf<
            (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
        >();
        // oxlint-disable-next-line typescript/unbound-method -- type-level assertion only.
        expectTypeOf(counter.connect).toEqualTypeOf<
            (address: SocketAddress | string, options?: SocketOptions) => Socket
        >();
    });

    it("infers the RPC surface and rejects invalid calls", () => {
        const { namespace } = createNamespace();

        const counter = Counter.stub(namespace, "global");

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

    it("keeps the static callable when a method is named stub", () => {
        const WithStubMethod = defineDurableObject({
            methods: {
                stub: () => "instance-method",
                ping: () => "pong",
            },
        });

        const { namespace, stub } = createNamespace();

        expect(WithStubMethod.stub(namespace, "global")).toBe(stub);
        expect(namespace.idFromName).toHaveBeenCalledWith("global");
    });
});
