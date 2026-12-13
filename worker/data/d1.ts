export const changedRows = (result: D1Result<unknown>): number => result.meta?.changes ?? 0
