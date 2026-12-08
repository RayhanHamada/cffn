import { defineWorkflow } from "@cffn/cffn";

/** Payload used to start one order. */
export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export interface OrderOutput {
    readonly orderId: string;
    readonly reservation: string;
    readonly receipt: string;
}

/**
 * A workflow defined with `@cffn/cffn` instead of a `WorkflowEntrypoint` subclass.
 *
 * The curried generics pin `Env` and the instance payload before handlers are
 * inferred, so every step and lifecycle hook gets fully typed `wf` contexts.
 */
export const OrderWorkflow = defineWorkflow<Env, OrderParams>()({
    steps: {
        reserve: (_wf, orderId: string) => `reservation:${orderId}`,

        charge: {
            run: (wf, amount: number) => {
                if (amount <= 0) {
                    throw new Error("amount must be positive");
                }

                return `receipt:${amount}:${wf.params.orderId}`;
            },
            retries: { limit: 3, delay: "1 second", backoff: "linear" },
            timeout: "30 seconds",
        },
    },

    /** Runs before `run` on every engine lifetime (including replays). */
    onStart: (wf) => {
        console.log("order workflow started", wf.instanceId, wf.params.orderId);
    },

    /** Same `(wf, event)` shape as a native `WorkflowEntrypoint.run`. */
    async run(wf, _event, _step) {
        const reservation = await wf.steps.reserve(wf.params.orderId);
        const receipt = await wf.steps.charge(wf.params.amount);

        const output: OrderOutput = {
            orderId: wf.params.orderId,
            reservation,
            receipt,
        };

        return output;
    },

    /** Runs after `run` resolves, before the engine records the output. */
    onComplete: (_wf, output) => {
        console.log("order workflow completed", output.orderId);
    },

    /** Runs when `init`, `onStart`, `run`, or `onComplete` throws. */
    onError: (wf, error) => {
        console.error(
            "order workflow failed",
            wf.instanceId,
            wf.params.orderId,
            error
        );
    },
});
