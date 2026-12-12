import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import {
    ArrowRight,
    Boxes,
    Braces,
    FlaskConical,
    Layers,
    ShieldCheck,
    Terminal,
    Workflow,
    Zap,
} from "lucide-react";

import {
    CodeWindow,
    CommandPill,
    InstallPill,
    SKILLS_INSTALL_COMMAND,
} from "@/components/landing/code";
import { baseOptions } from "@/lib/layout.shared";
import { gitConfig } from "@/lib/shared";

const HERO_CODE = `import { defineDurableObject } from "@cffn/cffn";

export const Counter = defineDurableObject({
  vars: { hits: 0 },
  methods: {
    increment(ctx, by: number) {
      ctx.vars.hits += by;
      return ctx.vars.hits;
    },
  },
});

const counter = Counter.stub(env.COUNTER, "global");
const hits = await counter.increment(1);
//    ^? number`;

const CLASS_CODE = `export class Counter extends DurableObject<Env> {
  #hits = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void this.ctx.blockConcurrencyWhile(async () => {
      const stored = await this.ctx.storage.get<number>("hits");
      this.#hits = stored ?? 0;
    });
  }

  async increment(by: number) {
    this.#hits += by;
    await this.ctx.storage.put("hits", this.#hits);
    return this.#hits;
  }
}`;

const DURABLE_OBJECT_CODE = `export const Counter = defineDurableObject({
  vars: { hits: 0 },

  init: async (ctx) => {
    const stored = await ctx.storage.get<number>("hits");
    ctx.vars.hits = stored ?? 0;
  },

  methods: {
    async increment(ctx, by: number) {
      ctx.vars.hits += by;
      await ctx.storage.put("hits", ctx.vars.hits);
      return ctx.vars.hits;
    }
  },
});`;

const WORKFLOW_CODE = `import { defineWorkflow } from "@cffn/cffn";

export const OrderWorkflow = defineWorkflow<
  Env,
  { orderId: string }
>()({
  steps: {
    charge: {
      run: (wf) => \`receipt:\${wf.params.orderId}\`,
      retries: { limit: 3, delay: "10 seconds" },
      timeout: "1 minute",
    },
  },

  async run(wf) {
    return { receipt: await wf.steps.charge() };
  },

  onComplete: (_wf, output) => {
    console.log("completed", output.receipt);
  },
});`;

const STUB_CODE = `import { Counter } from "./counter.ts";
import { OrderWorkflow } from "./order-workflow.ts";

const counter = Counter.stub(env.COUNTER, "global");
const hits = await counter.increment(1);
//    ^? number

const orders = OrderWorkflow.client(env.ORDER_WORKFLOW);
const run = await orders.create({
  params: { orderId: "order-1" },
});
const { output } = await run.status();
//    ^? { receipt: string } | undefined`;

const FEATURES = [
    {
        icon: Braces,
        title: "Typed RPC by construction",
        body: "Methods are declared once. The compiled class exposes them, and Counter.stub removes the definition's ctx while turning every result into Promise<Awaited<Result>>.",
    },
    {
        icon: Layers,
        title: "vars, scoped to the instance",
        body: "Plain values are structured-cloned per instance, so two objects in one isolate never share state. A factory handles WeakMaps and functions.",
    },
    {
        icon: ShieldCheck,
        title: "init blocks concurrency",
        body: "Your initializer runs inside ctx.blockConcurrencyWhile before any RPC, alarm, fetch, or WebSocket event. No lazy-init races.",
    },
    {
        icon: Terminal,
        title: "Every lifecycle event",
        body: "Alarms, fetch, hibernatable WebSockets, and raw TCP each have a definition field instead of a prototype override.",
    },
    {
        icon: Workflow,
        title: "Workflows keep their guarantees",
        body: "Steps still run through native step.do, so retries, timeouts, replay caching, and rollbacks behave exactly as Cloudflare documents.",
    },
    {
        icon: FlaskConical,
        title: "Test without a runtime",
        body: "createTestDoCtx builds an in-memory state, runs init, and gives you typed runners for RPC methods, alarms, fetch, and sockets.",
    },
] as const;

const STATS = [
    { value: "0", label: "boilerplate classes" },
    { value: "1", label: "definition per object" },
    { value: "100%", label: "Cloudflare-native types" },
] as const;

const Hero = () => (
    <section className="border-fd-border relative isolate overflow-hidden border-b">
        <div
            aria-hidden
            className="landing-hero-glow pointer-events-none absolute inset-0 -z-10"
        />
        <div
            aria-hidden
            className="landing-grid pointer-events-none absolute inset-0 -z-10 opacity-40"
        />
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 pt-16 pb-14 text-center sm:pt-24">
            <span className="border-fd-border bg-fd-card/80 text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur">
                <Zap className="text-fd-primary size-3.5" aria-hidden />
                Functional API for Workers, Durable Objects &amp; Workflows
            </span>

            <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-6xl">
                Cloudflare state, without the class ceremony.
            </h1>

            <p className="text-fd-muted-foreground mt-5 max-w-2xl text-base text-pretty sm:text-lg">
                cffn turns Worker entrypoints, Durable Objects, and Workflows
                into plain definitions — typed methods, per-instance vars,
                lifecycle hooks. It compiles to real{" "}
                <code className="bg-fd-muted rounded px-1.5 py-0.5 font-mono">
                    DurableObject
                </code>
                ,{" "}
                <code className="bg-fd-muted rounded px-1.5 py-0.5 font-mono">
                    WorkflowEntrypoint
                </code>
                , and{" "}
                <code className="bg-fd-muted rounded px-1.5 py-0.5 font-mono">
                    ExportedHandler
                </code>{" "}
                objects.
            </p>

            <div className="mt-8 flex flex-col items-center gap-3">
                <InstallPill />
                <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link
                        className="bg-fd-primary text-fd-primary-foreground focus-visible:outline-fd-ring inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                        params={{ _splat: "" }}
                        to="/docs/$"
                    >
                        Get started
                        <ArrowRight className="size-4" aria-hidden />
                    </Link>
                    <Link
                        className="border-fd-border bg-fd-card hover:bg-fd-accent focus-visible:outline-fd-ring inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                        params={{ _splat: "durable-objects" }}
                        to="/docs/$"
                    >
                        Read the API
                    </Link>
                    <a
                        className="text-fd-muted-foreground hover:text-fd-foreground inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
                        href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        GitHub
                    </a>
                </div>
            </div>

            <div className="mt-12 w-full max-w-3xl text-left">
                <CodeWindow file="src/counter.ts">{HERO_CODE}</CodeWindow>
            </div>

            <dl className="mt-10 grid w-full max-w-2xl grid-cols-3 gap-4">
                {STATS.map((stat) => (
                    <div
                        className="border-fd-border bg-fd-card/60 rounded-xl border px-3 py-4 backdrop-blur"
                        key={stat.label}
                    >
                        <dt className="sr-only">{stat.label}</dt>
                        <dd className="text-xl font-semibold sm:text-2xl">
                            {stat.value}
                        </dd>
                        <dd className="text-fd-muted-foreground mt-1 text-xs">
                            {stat.label}
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    </section>
);

const BeforeAfter = () => (
    <section className="border-fd-border bg-fd-background border-b">
        <div className="mx-auto max-w-6xl px-4 py-16">
            <div className="mx-auto max-w-2xl text-center">
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Same object. Less scaffolding.
                </h2>
                <p className="text-fd-muted-foreground mt-3">
                    The lifecycle, the RPC surface, and the state all collapse
                    into one description you can read top to bottom.
                </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-2">
                <div className="min-w-0">
                    <p className="text-fd-muted-foreground mb-2 font-mono text-xs tracking-wide uppercase">
                        Hand-written class
                    </p>
                    <CodeWindow file="counter.ts">{CLASS_CODE}</CodeWindow>
                </div>
                <div className="min-w-0">
                    <p className="text-fd-primary mb-2 font-mono text-xs tracking-wide uppercase">
                        cffn definition
                    </p>
                    <CodeWindow file="counter.ts">
                        {DURABLE_OBJECT_CODE}
                    </CodeWindow>
                </div>
            </div>
        </div>
    </section>
);

const Features = () => (
    <section className="border-fd-border border-b">
        <div className="mx-auto max-w-6xl px-4 py-16">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                        What stays true
                    </h2>
                    <p className="text-fd-muted-foreground mt-2 max-w-xl">
                        cffn is a thin layer over the runtime. Every guarantee
                        you rely on is still the runtime&apos;s guarantee.
                    </p>
                </div>
                <Link
                    className="text-fd-primary inline-flex items-center gap-1.5 text-sm font-medium"
                    params={{ _splat: "durable-objects" }}
                    to="/docs/$"
                >
                    Full Durable Objects guide
                    <ArrowRight className="size-4" aria-hidden />
                </Link>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {FEATURES.map((feature) => (
                    <article
                        className="group border-fd-border bg-fd-card/60 hover:border-fd-primary/40 hover:bg-fd-card rounded-xl border p-5 transition-colors"
                        key={feature.title}
                    >
                        <feature.icon
                            className="text-fd-primary size-5"
                            aria-hidden
                        />
                        <h3 className="mt-4 text-sm font-semibold">
                            {feature.title}
                        </h3>
                        <p className="text-fd-muted-foreground mt-2 text-sm text-pretty">
                            {feature.body}
                        </p>
                    </article>
                ))}
            </div>
        </div>
    </section>
);

const Showcase = () => (
    <section className="border-fd-border border-b">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-2 lg:items-center">
            <div>
                <span className="border-fd-border bg-fd-card text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
                    <Boxes className="size-3.5" aria-hidden />
                    Durable Objects
                </span>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                    One definition, every lifecycle event.
                </h2>
                <p className="text-fd-muted-foreground mt-3">
                    Methods, vars, init, alarms, fetch, WebSockets, and raw TCP
                    live in one object. The compiled class installs each handler
                    on the prototype, so the runtime sees a normal Durable
                    Object.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                        "vars are structured-cloned per instance or built by a (state, env) factory",
                        "init runs inside blockConcurrencyWhile, before any event",
                        "Reserved lifecycle names are rejected at definition time",
                        "cloudflare:workers stays external in the bundle",
                    ].map((item) => (
                        <li className="flex gap-2.5" key={item}>
                            <span
                                aria-hidden
                                className="bg-fd-primary mt-1.5 size-1.5 shrink-0 rounded-full"
                            />
                            <span className="text-fd-muted-foreground">
                                {item}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
            <CodeWindow file="src/counter.ts">{DURABLE_OBJECT_CODE}</CodeWindow>
        </div>
    </section>
);

const WorkflowShowcase = () => (
    <section className="border-fd-border border-b">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-2 lg:items-center">
            <div className="min-w-0 lg:order-2">
                <span className="border-fd-border bg-fd-card text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
                    <Workflow className="size-3.5" aria-hidden />
                    Workflows
                </span>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                    Steps that still retry, replay, and roll back.
                </h2>
                <p className="text-fd-muted-foreground mt-3">
                    Declare steps next to the run body. cffn wires each call to
                    the native step.do with your retry, timeout, and sensitivity
                    config — plus onStart, onComplete, and onError hooks.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                        "defineWorkflow<Env, Params>() pins the payload once",
                        "Step names and order drive replay, so wf.runStep helps in loops",
                        "OrderWorkflow.client types create params and status().output",
                        "Lifecycle hooks re-run on hibernation: keep them idempotent",
                    ].map((item) => (
                        <li className="flex gap-2.5" key={item}>
                            <span
                                aria-hidden
                                className="bg-fd-primary mt-1.5 size-1.5 shrink-0 rounded-full"
                            />
                            <span className="text-fd-muted-foreground">
                                {item}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
            <div className="min-w-0 lg:order-1">
                <CodeWindow file="src/order-workflow.ts">
                    {WORKFLOW_CODE}
                </CodeWindow>
            </div>
        </div>
    </section>
);

const StubShowcase = () => (
    <section className="border-fd-border bg-fd-card/30 border-b">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-2 lg:items-center">
            <div>
                <span className="border-fd-border bg-fd-card text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
                    <Braces className="size-3.5" aria-hidden />
                    Clients
                </span>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                    The caller sees types, not plumbing.
                </h2>
                <p className="text-fd-muted-foreground mt-3">
                    Counter.stub resolves the target and returns the namespace
                    stub with ctx stripped; OrderWorkflow.client returns the
                    binding itself with status().output typed. Neither wraps the
                    object — no proxy, no lost identity.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                        className="bg-fd-primary text-fd-primary-foreground inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                        params={{ _splat: "getting-started" }}
                        to="/docs/$"
                    >
                        Wire it up
                        <ArrowRight className="size-4" aria-hidden />
                    </Link>
                    <Link
                        className="border-fd-border bg-fd-card inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium"
                        params={{ _splat: "workflows" }}
                        to="/docs/$"
                    >
                        Workflows guide
                    </Link>
                </div>
            </div>
            <CodeWindow file="src/index.ts">{STUB_CODE}</CodeWindow>
        </div>
    </section>
);

const AgentSkills = () => (
    <section className="border-fd-border bg-fd-card/30 border-b">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-2 lg:items-center">
            <div>
                <span className="border-fd-border bg-fd-card text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
                    <Terminal className="size-3.5" aria-hidden />
                    Agent skills
                </span>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                    Your agent already knows cffn.
                </h2>
                <p className="text-fd-muted-foreground mt-3">
                    Four Agent Skills teach Claude Code, Codex, Cursor, and
                    seventy more agents this API: Durable Objects, Workflows,
                    Worker handlers, and testing. One command installs all of
                    them into the agents it detects.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                        "Compatible with the skills.sh CLI and the agentskills.io spec",
                        "Generated docs pages mirror each SKILL.md, so nothing drifts",
                        "Read every skill in the docs before installing",
                    ].map((item) => (
                        <li className="flex gap-2.5" key={item}>
                            <span
                                aria-hidden
                                className="bg-fd-primary mt-1.5 size-1.5 shrink-0 rounded-full"
                            />
                            <span className="text-fd-muted-foreground">
                                {item}
                            </span>
                        </li>
                    ))}
                </ul>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                        className="bg-fd-primary text-fd-primary-foreground inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                        params={{ _splat: "skills" }}
                        to="/docs/$"
                    >
                        Read the skills
                        <ArrowRight className="size-4" aria-hidden />
                    </Link>
                </div>
            </div>
            <div className="min-w-0">
                <div className="border-fd-border bg-fd-card overflow-hidden rounded-xl border shadow-2xl shadow-black/5 dark:shadow-black/40">
                    <div className="border-fd-border flex items-center gap-2 border-b px-4 py-2.5">
                        <span className="bg-fd-error/70 size-2.5 rounded-full" />
                        <span className="bg-fd-warning/70 size-2.5 rounded-full" />
                        <span className="bg-fd-success/70 size-2.5 rounded-full" />
                    </div>
                    <div className="flex flex-col gap-4 p-5">
                        <pre className="landing-code overflow-x-auto font-mono text-xs leading-6">
                            <code>
                                <span className="text-fd-muted-foreground italic">
                                    {
                                        "# install every skill into detected agents\n"
                                    }
                                </span>
                                {"$ "}
                                {SKILLS_INSTALL_COMMAND}
                            </code>
                        </pre>
                        <div>
                            <CommandPill command={SKILLS_INSTALL_COMMAND} />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </section>
);

const Closing = () => (
    <section className="relative overflow-hidden">
        <div
            aria-hidden
            className="landing-closing-glow pointer-events-none absolute inset-0 -z-10"
        />
        <div className="mx-auto max-w-3xl px-4 py-20 text-center">
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Define state once. Let cffn be the class.
            </h2>
            <p className="text-fd-muted-foreground mt-4">
                Two guides, one install, no runtime wrapper. Start with the
                Durable Object you already have in mind.
            </p>
            <div className="mt-4 flex flex-col items-center justify-center gap-2">
                <CommandPill command={SKILLS_INSTALL_COMMAND} />
                <p className="text-fd-muted-foreground text-xs">
                    Optional: install the agent skills so your coding agent
                    writes this API correctly on the first try.
                </p>
            </div>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <InstallPill />
                <Link
                    className="bg-fd-primary text-fd-primary-foreground inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                    params={{ _splat: "" }}
                    to="/docs/$"
                >
                    Open the docs
                    <ArrowRight className="size-4" aria-hidden />
                </Link>
            </div>
            <p className="text-fd-muted-foreground mt-10 font-mono text-xs">
                Inspired by{" "}
                <a
                    className="hover:text-fd-foreground underline underline-offset-4"
                    href="https://github.com/rivet-dev/rivet/tree/main/rivetkit-typescript"
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    RivetKit
                </a>
            </p>
        </div>
    </section>
);

const Home = () => (
    <HomeLayout {...baseOptions()}>
        <Hero />
        <BeforeAfter />
        <Features />
        <Showcase />
        <AgentSkills />
        <WorkflowShowcase />
        <StubShowcase />
        <Closing />
    </HomeLayout>
);

export const Route = createFileRoute("/")({
    component: Home,
    head: () => ({
        meta: [
            {
                title: "cffn — Durable Objects and Workflows as plain functions",
            },
            {
                name: "description",
                content:
                    "A functional, typed API over Cloudflare Workers, Durable Objects, and Workflows. Define handlers, methods, vars, and lifecycle hooks; cffn compiles real runtime objects.",
            },
        ],
    }),
});
