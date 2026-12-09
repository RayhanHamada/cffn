export interface WorkflowLog {
    readonly eventId: number;
    readonly type: WorkflowInstanceEvent["type"];
    readonly stepName: string | null;
    readonly timestamp: number;
}
