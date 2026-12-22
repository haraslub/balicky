export const isTerminal = (status) =>
  ["collected", "returned", "cancelled"].includes(status);
