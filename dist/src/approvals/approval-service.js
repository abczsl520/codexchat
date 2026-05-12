export class ApprovalService {
    request(runId, reason) {
        const now = new Date().toISOString();
        return {
            id: `approval_${Date.now()}`,
            runId,
            state: "REQUESTED",
            reason,
            createdAt: now,
            updatedAt: now,
        };
    }
    notify(request) {
        return { ...request, state: "NOTIFIED", updatedAt: new Date().toISOString() };
    }
    decide(request, decision) {
        return {
            ...request,
            state: decision === "approve" ? "APPROVED" : "DENIED",
            updatedAt: new Date().toISOString(),
        };
    }
    apply(request) {
        if (request.state !== "APPROVED")
            throw new Error(`Cannot apply approval in state ${request.state}`);
        return { ...request, state: "APPLIED", updatedAt: new Date().toISOString() };
    }
}
