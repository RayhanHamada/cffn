import { createFactory } from "hono/factory";

export interface AppEnv {
    Bindings: Env;
}

const factory = createFactory<AppEnv>();

export const app = factory.createApp();

export const { defineHandler } = factory;
