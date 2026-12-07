/** Bindings declared in `cloudflare.config.ts`, typed without generated files. */
declare namespace Cloudflare {
    interface Env {
        readonly GREETING: string;
        readonly COUNTER: DurableObjectNamespace<
            InstanceType<typeof import("./counter.ts").Counter>
        >;
    }

    interface GlobalProps {
        mainModule: typeof import("./index.ts");
        durableNamespaces: "Counter";
    }
}

type Env = Cloudflare.Env;
