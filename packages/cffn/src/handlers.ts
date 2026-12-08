/**
 * A functional Worker default export.
 *
 * Each field has the same signature as {@link ExportedHandler}; `handlers`
 * only types the object and returns it unchanged.
 */
export type HandlersDefinition<Env, QueueMessage = unknown> = ExportedHandler<
    Env,
    QueueMessage
>;

/**
 * Defines a Worker default export from a plain object.
 *
 * ```ts
 * export default handlers({
 *   fetch(request, env, ctx) {
 *     return Response.json({ url: request.url });
 *   },
 * });
 * ```
 *
 * `Env` defaults to `Cloudflare.Env`. Annotate a handler parameter
 * (`env: MyEnv`) or pass the type argument to use a different environment
 * type. Queue message types are inferred from an annotated
 * `MessageBatch<T>`, or set as the second type argument.
 */
export const handlers = <Env = Cloudflare.Env, QueueMessage = unknown>(
    definition: HandlersDefinition<Env, QueueMessage>
): ExportedHandler<Env, QueueMessage> => definition;
