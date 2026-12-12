const errorSchema = {
    type: "object",
    properties: {
        error: { type: "string" },
    },
    required: ["error"],
} as const;

const counterStateSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        hits: { type: "integer" },
        total: { type: "number" },
        lastAlarmAt: {
            type: ["number", "null"],
            description: "Epoch milliseconds of the last alarm, if any.",
        },
        calls: {
            type: "array",
            items: { type: "string" },
            description: "Handler invocations recorded in vars.",
        },
    },
    required: ["id", "hits", "total", "lastAlarmAt", "calls"],
} as const;

const bareStateSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        hits: { type: "integer" },
        total: { type: "number" },
    },
    required: ["id", "hits", "total"],
} as const;

const bareStateEnvelopeSchema = {
    type: "object",
    properties: {
        name: { type: "string" },
        state: bareStateSchema,
    },
    required: ["name", "state"],
} as const;

const counterIncrementSchema = {
    type: "object",
    properties: {
        hits: { type: "integer" },
        total: { type: "number" },
    },
    required: ["hits", "total"],
} as const;

const scheduledResetSchema = {
    type: "object",
    properties: {
        scheduledAt: {
            type: "number",
            description: "Epoch milliseconds when the alarm fires.",
        },
    },
    required: ["scheduledAt"],
} as const;

const fetchSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        url: { type: "string" },
        hits: { type: "integer" },
    },
    required: ["id", "url", "hits"],
} as const;

const workflowCreatedSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
    },
    required: ["id"],
} as const;

const dynamicWorkflowCreatedSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        tenantId: { type: "string" },
    },
    required: ["id", "tenantId"],
} as const;

const orderOutputSchema = {
    type: "object",
    properties: {
        orderId: { type: "string" },
        reservation: { type: "string" },
        receipt: { type: "string" },
    },
    required: ["orderId", "reservation", "receipt"],
} as const;

const dynamicOrderOutputSchema = {
    type: "object",
    properties: {
        tenantId: { type: "string" },
        orderId: { type: "string" },
        receipt: { type: "string" },
    },
    required: ["tenantId", "orderId", "receipt"],
} as const;

const workflowStatusSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        status: {
            type: "string",
            description: "The Workflow instance status reported by Cloudflare.",
        },
        output: orderOutputSchema,
    },
    required: ["id", "status"],
} as const;

const dynamicWorkflowStatusSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        status: {
            type: "string",
            description: "The Workflow instance status reported by Cloudflare.",
        },
        output: dynamicOrderOutputSchema,
    },
    required: ["id", "status"],
} as const;

const nameParameter = {
    name: "name",
    in: "query",
    required: false,
    description: "Named Durable Object instance. Defaults to `global`.",
    schema: { type: "string", default: "global" },
} as const;

const complexityParameter = {
    name: "by",
    in: "query",
    required: false,
    description: "Positive integer to add. Defaults to 1.",
    schema: { type: "integer", minimum: 1, default: 1 },
} as const;

const delayParameter = {
    name: "delayMs",
    in: "query",
    required: false,
    description: "Delay before the alarm fires, in milliseconds (minimum 0).",
    schema: { type: "number", minimum: 0, default: 0 },
} as const;

const orderIdParameter = {
    name: "orderId",
    in: "query",
    required: false,
    description: "Order id. Defaults to a random UUID.",
    schema: { type: "string" },
} as const;

const amountParameter = {
    name: "amount",
    in: "query",
    required: false,
    description: "Positive order amount. Defaults to 1.",
    schema: { type: "number", exclusiveMinimum: 0, default: 1 },
} as const;

const tenantIdParameter = {
    name: "tenantId",
    in: "query",
    required: false,
    description: "Tenant whose workflow module handles the order.",
    schema: { type: "string", default: "demo" },
} as const;

const idPathParameter = {
    name: "id",
    in: "path",
    required: true,
    description: "Workflow instance id.",
    schema: { type: "string" },
} as const;

const counterStateResponse = {
    description: "Current counter state.",
    content: {
        "application/json": {
            schema: { $ref: "#/components/schemas/CounterState" },
        },
    },
} as const;

const bareStateResponse = {
    description: "Current bare Durable Object state.",
    content: {
        "application/json": {
            schema: { $ref: "#/components/schemas/BareState" },
        },
    },
} as const;

const bareStateEnvelopeResponse = {
    description: "The bare Durable Object's name and state.",
    content: {
        "application/json": {
            schema: { $ref: "#/components/schemas/BareStateEnvelope" },
        },
    },
} as const;

const badRequestResponse = {
    description: "A query parameter failed validation.",
    content: {
        "application/json": { schema: { $ref: "#/components/schemas/Error" } },
    },
} as const;

/** OpenAPI document rendered at `/` and served at `/openapi.json`. */
export const openApiDocument = {
    openapi: "3.1.0",
    info: {
        title: "cffn playground API",
        version: "0.0.0",
        description:
            "The HTTP surface of the @cffn/cffn playground: Durable Object RPC through typed stubs, a hand-written Durable Object class, static Workflows, and dynamic Workflows loaded with Worker Loader.",
    },
    tags: [
        {
            name: "Counter",
            description: "Durable Object written with defineDurableObject.",
        },
        {
            name: "Bare",
            description: "Plain DurableObject subclass, without cffn.",
        },
        {
            name: "Workflow",
            description: "Static Workflow defined with defineWorkflow.",
        },
        {
            name: "Dynamic Workflow",
            description: "Per-tenant Workflow code loaded at run time.",
        },
    ],
    paths: {
        "/counter": {
            get: {
                tags: ["Counter"],
                summary: "Read counter state",
                operationId: "getCounter",
                parameters: [nameParameter],
                responses: {
                    "200": counterStateResponse,
                    "400": badRequestResponse,
                },
            },
        },
        "/increment": {
            post: {
                tags: ["Counter"],
                summary: "Increment the counter",
                operationId: "incrementCounter",
                parameters: [nameParameter, complexityParameter],
                responses: {
                    "200": {
                        description: "The updated counter.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/CounterIncrement",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/reset": {
            post: {
                tags: ["Counter"],
                summary: "Reset vars and stored state",
                operationId: "resetCounter",
                parameters: [nameParameter],
                responses: {
                    "200": counterStateResponse,
                    "400": badRequestResponse,
                },
            },
        },
        "/schedule": {
            post: {
                tags: ["Counter"],
                summary: "Schedule the alarm that resets hits",
                operationId: "scheduleCounterReset",
                parameters: [nameParameter, delayParameter],
                responses: {
                    "200": {
                        description: "The scheduled alarm time.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ScheduledReset",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/ws": {
            get: {
                tags: ["Counter"],
                summary: "Open a hibernatable WebSocket",
                description:
                    "With `Upgrade: websocket`, forwards the request to the Durable Object and speaks the definition's `websocket.message` protocol. Without the upgrade header, returns the counter's JSON state.",
                operationId: "counterWebSocket",
                parameters: [nameParameter],
                responses: {
                    "101": { description: "WebSocket upgrade accepted." },
                    "200": {
                        description:
                            "State returned when the request is not an upgrade.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/FetchState",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/bare": {
            get: {
                tags: ["Bare"],
                summary: "Read the bare object's state",
                operationId: "getBareState",
                parameters: [nameParameter],
                responses: {
                    "200": bareStateEnvelopeResponse,
                    "400": badRequestResponse,
                },
            },
        },
        "/bare/increment": {
            post: {
                tags: ["Bare"],
                summary: "Increment through native class RPC",
                operationId: "incrementBare",
                parameters: [nameParameter, complexityParameter],
                responses: {
                    "200": {
                        description: "The updated bare counter.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/CounterIncrement",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/bare/reset": {
            post: {
                tags: ["Bare"],
                summary: "Reset the bare object",
                operationId: "resetBare",
                parameters: [nameParameter],
                responses: {
                    "200": bareStateResponse,
                    "400": badRequestResponse,
                },
            },
        },
        "/bare/schedule": {
            post: {
                tags: ["Bare"],
                summary: "Schedule the bare object's alarm",
                operationId: "scheduleBareReset",
                parameters: [nameParameter, delayParameter],
                responses: {
                    "200": {
                        description: "The scheduled alarm time.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ScheduledReset",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/bare/fetch": {
            get: {
                tags: ["Bare"],
                summary: "Call the class fetch handler",
                operationId: "fetchBare",
                parameters: [nameParameter],
                responses: {
                    "200": {
                        description: "The class fetch handler's response.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/FetchState",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/bare/ws": {
            get: {
                tags: ["Bare"],
                summary: "Open a WebSocket through the bare class",
                description:
                    "With `Upgrade: websocket`, calls the class's `fetch` handler, which accepts the socket with `this.ctx.acceptWebSocket`.",
                operationId: "bareWebSocket",
                parameters: [nameParameter],
                responses: {
                    "101": { description: "WebSocket upgrade accepted." },
                    "200": {
                        description: "The class fetch handler's JSON response.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/FetchState",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/workflow": {
            post: {
                tags: ["Workflow"],
                summary: "Start an OrderWorkflow instance",
                operationId: "createWorkflow",
                parameters: [orderIdParameter, amountParameter],
                responses: {
                    "200": {
                        description: "The created instance id.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/WorkflowCreated",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/workflow/{id}": {
            get: {
                tags: ["Workflow"],
                summary: "Read an OrderWorkflow instance",
                operationId: "getWorkflow",
                parameters: [idPathParameter],
                responses: {
                    "200": {
                        description: "The instance status and typed output.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/WorkflowStatus",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/dynamic-workflow": {
            post: {
                tags: ["Dynamic Workflow"],
                summary: "Start a Workflow whose code is loaded per tenant",
                operationId: "createDynamicWorkflow",
                parameters: [
                    tenantIdParameter,
                    orderIdParameter,
                    amountParameter,
                ],
                responses: {
                    "200": {
                        description: "The created instance id and its tenant.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/DynamicWorkflowCreated",
                                },
                            },
                        },
                    },
                    "400": badRequestResponse,
                },
            },
        },
        "/dynamic-workflow/{id}": {
            get: {
                tags: ["Dynamic Workflow"],
                summary: "Read a dynamically loaded Workflow instance",
                operationId: "getDynamicWorkflow",
                parameters: [idPathParameter, tenantIdParameter],
                responses: {
                    "200": {
                        description: "The instance status and typed output.",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/DynamicWorkflowStatus",
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    components: {
        schemas: {
            Error: errorSchema,
            CounterState: counterStateSchema,
            BareState: bareStateSchema,
            BareStateEnvelope: bareStateEnvelopeSchema,
            CounterIncrement: counterIncrementSchema,
            ScheduledReset: scheduledResetSchema,
            FetchState: fetchSchema,
            WorkflowCreated: workflowCreatedSchema,
            DynamicWorkflowCreated: dynamicWorkflowCreatedSchema,
            WorkflowStatus: workflowStatusSchema,
            DynamicWorkflowStatus: dynamicWorkflowStatusSchema,
            OrderOutput: orderOutputSchema,
            DynamicOrderOutput: dynamicOrderOutputSchema,
        },
    },
} as const;
